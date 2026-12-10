# TravelMap：Phase 0 架构决策

研究日期：2026-12-09。本文保留初始 Phase 0 技术决策；当前已推进到 Phase 2 首批景点探索，实际实现和限制以 README.md、development.md 为准。Phase 3–6 和完整 MVP 尚未实现。

## 1. 整体架构

浏览器 React → 领域接口（MapProvider / PlaceProvider / RouteProvider）→ NestJS 服务 → 高德、PostgreSQL/PostGIS。地图渲染直接读取获准的底图服务；高德服务端 Key 不进入浏览器。日本交通将单独实现 TransitProvider，行程模型包含 travelMode，区分时刻表与实时状态。

## 2. 技术选型

| 层 | 选择及理由 | 本阶段 |
|---|---|---|
| 前端 | React、TypeScript、Vite：组件化、类型边界、快速开发 | 实现 |
| 样式/状态/页面 | Tailwind、Zustand、React Router：统一视觉、轻量状态、后续路由扩展 | 实现 |
| 地图 | MapLibre GL JS：WebGL、GeoJSON 聚合、可替换底图 | 实现 |
| 后端 | NestJS：按 Places、Routes、Trips、Users、Favorites 分模块 | 设计 |
| 数据库 | PostgreSQL + PostGIS：空间索引、视野范围查询 | 设计 |
| 数据管道 | Osmium 裁剪/过滤，osm2pgsql flex 导入 | 研究 |
| 自托管底图 | Protomaps + PMTiles：对象存储与 HTTP Range | 预留 |

## 3. 开源研究

详见 [data-sources.md](data-sources.md)：记录 README、许可证、维护证据、示例及复用接口。仅安装 npm 依赖，不复制上游仓库。

## 4. 地图获取

Phase 1 使用 https://tile.openstreetmap.org/{z}/{x}/{y}.png，浏览器正常缓存与 Referer，始终显示 OSM 署名；不预取、不批量下载、不做离线缓存。浅色与标准样式复用同一数据源，仅改变栅格绘制样式。生产流量应迁移到适用授权的供应商或自托管，支持环境变量切换。

Geofabrik 当前中国页面没有列出云南/四川等省级子下载项，不能推测 URL。数据阶段优先从合法区域提取服务获取范围数据；若使用 Geofabrik 中国 PBF，先确认资源预算，再以省界 polygon 用 Osmium extract 裁剪。Phase 0/1 不下载全国 PBF。

## 5. 景点获取

Phase 2 从真实 OSM 对象获取标签与坐标：tourism=attraction/viewpoint/hotel、natural=peak/water、historic=castle、amenity=restaurant/fuel/charging_station/hospital、railway=station。小范围离线提取并保留对象 ID、来源 URL、获取时间、原始坐标系、许可证。面状景点的代表点不视作车辆入口。逐一核对梅里雪山等首批地点；没有核验的坐标不入种子库。图片独立保存作者、许可及来源，未取得图片时显示明确占位图。高德数据与 OSM 来源分开处理，按服务条款决定缓存，不混合发布受限数据库。

## 6. 坐标处理

统一类型为 {longitude, latitude, coordinateSystem}，坐标系明确为 WGS84 / GCJ-02 / BD-09。地图边界只接受 WGS84，经纬度顺序固定 longitude, latitude；Web Mercator 是渲染投影，不是另一个业务经纬度类型。高德请求按官方要求转为 GCJ-02，返回结果在适配层转换后才能绘制。官方转换端点支持输入 GPS/Baidu 等转高德，不能误认为支持反向 WGS84。Phase 3 前实现并单独验证近似逆转换，保存原值与转换元信息，验证国内基准点、境外点、边界、往返误差、非法范围；精度以独立基准点校验，不只测往返。Phase 1 不调用高德、不实现未经验证的转换。

## 7. 目录

```text
apps/web/src/{components/Map,pages,stores,services}
apps/api/                 # 后端设计说明，尚未启动服务
packages/shared-types/   # 业务类型，不依赖地图 SDK
packages/map-core/       # 地图与服务契约
packages/geo-utils/      # 坐标验证、区域视图
data/{poi,geojson,imports}/
docs/{architecture,data-sources,api,development}.md
tests/                   # 单元及浏览器验收
```

## 8. 环境变量

见根目录 .env.example。VITE_MAP_TILE_URL、VITE_MAP_ATTRIBUTION 是公开配置；AMAP_WEB_SERVICE_KEY、DATABASE_URL、PORT 为未来服务端配置，不得加 VITE_ 前缀。无密钥情况下不请求高德，不输出虚构路线或数值。后续 Mock provider 必须显式标注且不伪造道路。

## 9. 开发顺序与验收

Phase 0：资料核验 → 架构/数据/接口方案 → 进入 Phase 1。
Phase 1：monorepo → React 外壳 → MapLibre 适配器 → 真实栅格地图 → 平移缩放旋转、全屏、底图样式、折叠面板 → 单元测试/构建/实际浏览器验证。
Phase 2：真实 POI、WebGL 气泡、聚合、详情收藏、地图添加。Phase 3：高德搜索。Phase 4：真实道路路线。Phase 5：多日管理。Phase 6：PostGIS 持久化。

## 10. API Key

Phase 1 不需要 Key。Phase 3/4 需要在高德开放平台申请 Web 服务 Key，确认账户对应的 POI、驾车规划权限与配额。底图如换商业服务，需相应的可公开且域名受限的浏览器 token；不能复用服务端密钥。日本数据服务尚未选定，不提前申请。
