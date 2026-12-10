# API 实现与后续设计

## 已实现的地点接口

开发环境由 Vite 的服务端中间件提供同源接口；独立启动为 `npm run dev:api`，仅绑定本机 3001。实现位于 `apps/api/src`，与浏览器 bundle 分离。无需数据库。地点接口接受 GET，路线接口接受 POST；跨站 Origin 请求拒绝；本机全局限制每分钟 60 次查询、最多 3 个并行高德请求，上游 10 秒超时。浏览器断开时中止上游请求。

| 接口 | 输入与输出 |
| --- | --- |
| GET /api/places/status | 仅返回 configured 和 provider，不返回 Key 或原始配置 |
| GET /api/places/search?q= | 2–80 字符关键词；至多 10 条 Place，包含 WGS84 坐标、GCJ-02 原值、近似转换方法、来源、稳定 ID |
| GET /api/places/amap-:id | 查询高德地点详情，返回归一化 Place |
| GET /api/places/reverse?longitude=&latitude=&coordinateSystem=WGS84 | 验证范围；先官方 gps→高德转换，再查询地址及至多 5 个附近名称；返回原始用户坐标，不用附近 POI 坐标替换选点 |

错误使用 `{error:{code,message}}`；400 参数无效、403 跨站、404 无结果、429 频率/配额限制、502 上游网络或数据异常、503 缺少配置或权限问题。无 Key 不发送上游请求，不伪造结果。上游 URL、原始异常和 Key 不写入浏览器错误响应。服务端 `.env` 使用 Node 读取，不通过 Vite 的公开环境变量暴露。

浏览器搜索 450ms 防抖；30 秒内存缓存最多 30 个关键词；关闭/改词取消请求。选点地址状态由 Zustand 统一管理，用独立 requestId 拒绝过时响应。只把用户收藏或加入行程的在线资料保存到个人本机草稿，不批量存储搜索库。

## 已实现的驾车路线接口

`POST /api/routes/driving`，Content-Type 为 `application/json`，请求体上限 32 KiB：

```json
{
  "dayId": "day-1",
  "strategy": "recommended",
  "points": [
    {"id": "custom-a", "name": "出发地", "coordinate": {"longitude": 100.2, "latitude": 26.8, "coordinateSystem": "WGS84"}},
    {"id": "custom-b", "name": "目的地", "coordinate": {"longitude": 100.3, "latitude": 26.9, "coordinateSystem": "WGS84"}}
  ]
}
```

示例坐标仅用于说明格式，不代表已核验的车辆入口。每次查询一个旅行日；dayId 可省略（兼容旧客户端默认 day-1），显式值须为 1–80 位字母、数字或连字符，返回同一个 dayId。支持当天 2–20 个唯一地点 ID，严格验证坐标系统、数值范围及策略。策略：recommended=32、avoid-congestion=33、highway=34、avoid-highway=35、less-tolls=36。

先使用官方 GPS 坐标转换，再按相邻地点顺序调用高德 v5/direction/driving（show_fields=cost,polyline）。每段返回稳定地点 ID、名称、ready/unavailable 状态、distanceMeters、durationSeconds、WGS84 geometry、道路名称、warnings 和 updatedAt；整条路线返回 dayId、strategy、segments、totalDistanceMeters、totalDurationSeconds、complete、provider、coordinateSystem 和 updatedAt。不可达段不含几何或伪造指标，距离和时间为 null，只累计成功段；complete=false 明示不完整。

服务端对成功路段缓存 60 秒（最多 100 项），缓存键包含有序 ID、坐标、策略，不包含展示编号或名称。每个上游请求 10 秒超时，整次规划最多 55 秒；浏览器 60 秒超时、650ms 防抖及请求版本校验。输入不足两个点时清空，同一天重算失败保留旧路线并标为过期。各旅行日独立保存状态、输入签名和道路缓存；切日只切换详情及高亮，不清空其他日期或重复请求。客户端最多并行两个日级任务，改动只取消该日期的旧请求。服务端道路缓存仍可共享相同路段，不存储个人旅行日。

道路端点偏离用户点超过 200 米、路线含未规避限行时返回提示。仅“无可行路线”转换为 unavailable 路段；配额、权限、网络和无效上游数据返回明确错误，不误报为道路不可达。输入错误 400、体积超限 413、非 JSON 415，其余错误沿用地点接口规则。

参考：[高德路径规划 2.0](https://developer.amap.com/api/webservice/guide/api/newroute)、[高德错误码](https://developer.amap.com/api/webservice/guide/tools/info)。

## 后续接口

Phase 1 完全运行于浏览器，没有后端接口或数据库运行要求。

| 后续接口 | 用途 |
|---|---|
| GET /api/places?q=&bbox=&category= | 验证 bbox、限制范围/数量，按来源搜索 |
| GET /api/places/:id | 详情及来源、数据更新时间 |
| GET/POST /api/trips | 查询/保存旅行 |
| GET/PUT /api/trips/:id | 读取/更新，版本号防止覆盖 |
| GET/POST/DELETE /api/favorites | 收藏持久化 |
| GET /api/users/me | 后续鉴权用户，不在客户端硬编码用户 ID |

数据库：users、trips、trip_days、destinations、routes、route_segments、favorite_places。所有权校验在服务端；地点 geometry(Point,4326)、路线 geometry(LineString,4326) 建 GiST 索引；按视野 ST_Intersects 查询。OSM 对象唯一键为 source + source_id；day_id + order 管理顺序，用户收藏用 user_id + destination_id 唯一约束。原始 GCJ-02/BD-09 值另列存储，不标记为 EPSG:4326。此为设计，迁移在 Phase 6 实现。


## 本机路线收藏与版本

当前没有新增数据库或云端收藏接口。草稿 travelmap-phase2-v1 的 version=3 新增稳定 tripId、tripName、createdAt/updatedAt、region、travelMode、routeViewMode、日期颜色和资料快照，兼容旧版草稿。路线收藏单独保存在 travelmap-route-library-v1。

FavoriteRoute 保存 id、tripId、favoriteName、favoritedAt 和 snapshot；snapshotVersion=1 的快照包含完整 trip、strategy、每个 dayId 对应 inputKey/DrivingRoute、endDate 和汇总统计。地点坐标与用途独立于路线几何保存，所以缓存无效时可以重算。恢复时验证坐标范围、路段端点 ID、几何、指标与输入签名，丢弃无效道路缓存而保留计划。

查看模式不写草稿；独立 backup 保留进入收藏前的原计划。编辑创建副本，新 ID 与收藏原件隔离，更新原收藏/另存新收藏是显式操作。收藏库写入失败保持原状态并展示错误。道路缓存超过 24 小时提示手动更新，保留旧值作为历史快照，不将其称为实时交通结果。


## 统一收藏中心数据（2026-12-10）

地点收藏新增独立的本机键 `travelmap-saved-places-v1`（version=1）：`places: FavoritePlace[]`。记录包含独立 id、destinationId、完整 Place 快照和 favoritedAt；旧记录日期未知时为 null。完整 Place 保留 source/sourceId、coordinate/coordinateSystem、category、description（备注）、image 等资料。

首次读取旧草稿的 favorites ID，并从内置、自定义和在线目录恢复资料；新键存在后以新库为准，不重复导入已经取消的旧收藏。按 destinationId 去重，先成功写入存储才更新界面。草稿中的旧 favorites 数组作为兼容镜像，切换路线快照时重新从全局地点库生成，不能回滚地点收藏。

路线库继续复用 `travelmap-route-library-v1` 与完整快照验证，不新增重复数据库表。FavoritesCenter 统一呈现两个独立库，分类及过滤状态由 favorites-store 管理。当前无用户系统，不伪造 userId 或云同步接口。


## 文件备份格式 v1（2026-12-10）

`TravelMapBackup` 包含 `format: "TravelMapBackup"`、`version: 1`、`exportedAt`、`workspace: {draft, returnTrip, editingRouteId}`、`favoritePlaces` 与 `favoriteRoutes`。draft/returnTrip 复用 snapshotVersion=1 的完整 TripSnapshot；returnTrip 可为 null。临时选点、当前 UI 状态、Key 与无关存储项不导出。文件上限 10 MiB。

`backup-format.ts` 为版本化读取入口，后续版本扩展应保留 v1 读取和显式迁移分支；不对未知版本猜测格式。导入使用字段白名单，校验 ID、每日引用、坐标系统、类别、数量、日期及路线策略；链接仅保留 HTTP(S)。道路缓存继续通过既有路线签名/几何校验，汇总指标由有效路段重新累计。无效道路缓存只丢弃缓存并提示，目的地不可用则拒绝整份导入。

合并按 destinationId / tripId，重复项可保留本机或采用文件内容。既有收藏主键不变；不同实体碰巧具有相同收藏主键时重新分配收藏主键，地点和旅行主键不变。工作行程恢复为用户显式选择。

`storage-transaction.ts` 在写入前把四个存储键的原值保存到 `travelmap-import-journal-v1`。写入全部成功后移除恢复记录，再一次更新 Zustand；期间暂停草稿订阅的重复持久化。失败回滚；启动时先处理尚未完成的恢复记录再读取各 store。恢复本身失败会保留记录并明确提示。备份导入不新增后端接口，也不会上传文件。


## 多旅行计划与备份 v2（2026-12-10）

`travelmap-trips-v1` 保存 `{version:1, activeTripId, plans: TripSnapshot[]}`，计划主键为 snapshot.trip.tripId。复用完整快照结构以保存每日地点、路线策略、有效几何及统计，不与 FavoriteRoute 混用。默认最多 30 份、本机序列化预算约 4 MB；实际可用容量还受浏览器其他数据影响。

原 `travelmap-phase2-v1` 保留当前可编辑草稿兼容镜像。启动时将原草稿和必要的返回行程迁移为计划；最新当前草稿合入计划库，验证输入签名后复用道路缓存。只读收藏视图不自动写入计划库；收藏编辑副本通过新的旅行 ID 自动归档。切换、创建、复制、删除通过可恢复的多键写入完成后再切换地图。

备份 `TravelMapBackup` 导出 version=2，新增 plans 和 activeTripId，保留 workspace 以及两类收藏。校验当前 workspace.draft 与计划库中的当前计划一致，拒绝缺失引用。v1 仍通过显式兼容分支读取，将 draft 与 returnTrip 按旅行 ID 转成计划集合。导入默认只合并收藏；显式恢复旅行计划时按同一 keep/replace 策略合并，保留本机其他计划。

导入恢复记录升级到 version=2，增加第五个键 travelmap-trips-v1；启动恢复仍兼容旧 version=1 的四键记录。路线几何自动保存采用 250ms 合并写入，相同数据不重复写入；计划编辑与切换会立即保存，pagehide 时刷新待保存内容。
