# 数据来源与开源调研

> 0.2 收录 62 个地点和 57 张实景照片。新增 24 个户外地点，其中 5 个仍待补授权配图。坐标核验范围、来源及待补项见 [户外景点核验记录](../data/poi/OUTDOOR-REVIEW.md)。以下旧数量为历史记录。


核验日期：2026-12-09。下列维护结论以公开仓库/发行页可见信息为依据，不保证未来服务可用。

| 项目 | License / 维护证据 | 阅读与复用结论 |
|---|---|---|
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) | BSD-3-Clause；[发行页](https://github.com/maplibre/maplibre-gl-js/releases) 有持续更新 | README 与[栅格示例](https://maplibre.org/maplibre-gl-js/docs/examples/add-a-raster-tile-source/)；复用 Map、addSource/addLayer、setPaintProperty、fitBounds、resize、GeoJSON cluster、控件 |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | 数据 ODbL；Geofabrik 有近期每日快照 | OSM 是数据项目而非一个可安装 SDK；道路/自然地物覆盖适合探索，景点完整度与可通行性须另行核查 |
| [Geofabrik](https://download.geofabrik.de/asia/china.html) | OSM 派生数据；中国 PBF 持续更新 | 当前页没有所需省级子分区；不虚构省级下载链接，后续采用区域提取或裁剪 |
| [Osmium tool](https://github.com/osmcode/osmium-tool) | [GPL-3.0 文本](https://raw.githubusercontent.com/osmcode/osmium-tool/master/LICENSE.txt)；仓库含构建、测试及发行入口，未标归档 | 阅读 README 构建流程；独立 CLI 处理 extract/tags-filter/export，不将 GPL 实现复制进应用 |
| [osm2pgsql](https://github.com/osm2pgsql-dev/osm2pgsql) | [GPL-2.0 文本](https://raw.githubusercontent.com/osm2pgsql-dev/osm2pgsql/master/COPYING)；README 仍维护依赖与构建流程，未标归档 | README 的 PostgreSQL/PostGIS 前提；后续采用 flex 输出定义业务表与增量更新 |
| [Protomaps basemaps](https://github.com/protomaps/basemaps) | 代码 BSD-3，地图设计 CC0，瓦片数据 ODbL；存在 CHANGELOG 和构建流程 | README 提供区域生成、主题/语言示例；styles 与 tiles 分离，适合后续自托管 |
| [PMTiles](https://github.com/protomaps/PMTiles) | [实现 BSD-3，规范 CC0/公有领域](https://raw.githubusercontent.com/protomaps/PMTiles/main/LICENSE)；README 记录 v3 规范、JS examples | 单文件分块读取，MapLibre 协议适配；静态存储须支持 Range/CORS；不是路线引擎 |

Osmium/osm2pgsql/Protomaps/PMTiles 已检查 README、许可与示例入口；本阶段不安装或运行数据管道，未做其吞吐量/部署验证。精确最新发布版本不作为选型前提。

## 在线服务

- [OSM 瓦片政策](https://operations.osmfoundation.org/policies/tiles/)：使用标准 URL、可见署名、浏览器正常标识和缓存，不批量下载、不预取；无 SLA。开发原型按可见视野加载。
- [高德 POI 搜索](https://lbs.amap.com/api/webservice/guide/api/search)：服务端代理查询，记录来源，不预先假定长期存储权限。
- [高德路径规划 2.0](https://lbs.amap.com/api/webservice/guide/api/newroute)：v5/direction/driving；策略按文档映射，后续核对账号权限及途经点限制。分段拼接须避免重复里程，并保留道路 geometry。
- [高德坐标转换](https://lbs.amap.com/api/webservice/guide/api/convert)：区分 GPS、Baidu、高德输入，不能将 GCJ-02 直接覆盖在 OSM 地图。

## Phase 3 实际接入（2026-12-09）

调用 [关键词搜索/ID 查询](https://lbs.amap.com/api/webservice/guide/api-advanced/search) 的 `/v3/place/text`、`/v3/place/detail`，以及[逆地理编码](https://lbs.amap.com/api/webservice/guide/api/georegeo) `/v3/geocode/regeo`。请求经服务端固定高德 HTTPS 地址发出，用户输入不能指定上游 URL。地址反查的 WGS84 输入先经官方 `/v3/assistant/coordinate/convert?coordsys=gps` 转换。Key 由用户本地配置，未包含于代码、文档或客户端资源。

搜索结果为独立的 `amap` 来源，不标注为 Wikidata/OSM；界面保留高德署名，照片不从搜索结果自动抓取。未批量导出或发布高德地点数据库。返回地点的 `originalCoordinate` 为 GCJ-02，地图 coordinate 为近似 WGS84；保留 `coordinateConversion`、sourceId、fetchedAt。

逆转换采用 [wandergis/coordtransform](https://github.com/wandergis/coordtransform) 的 GCJ 模型并迭代求解，MIT 许可保存在 `docs/licenses/coordtransform.txt`。矩形范围只是计算保护，不代表精确国界。境外服务未开放，不把该模型视为任意国家坐标变换。

用高德官方接口取得的三个独立参考快照见 `data/coordinate-checks/amap-reference.json`：北京约 0.113m、成都约 0.668m、梅里约 5.262m 的反算误差。它们是所测试点的结果，不是全国精度保证。测绘、法定边界及车辆入口精确定位不在本功能验证范围内。

## Phase 1 实际数据

在线 OSM 底图，无自建 POI、景点照片、路线、交通、天气、海拔数据。初始相机配置不代表景点坐标。浅色样式只是同一底图的低饱和显示，不是不同供应商或实时数据。

## 行政区边界补充（2026-12-09）

从 [geoBoundaries CHN ADM1 元数据](https://www.geoboundaries.org/api/current/gbOpen/CHN/ADM1/) 获取省级边界。boundaryID 为 CHN-ADM1-43563684；元数据记录原始来源为 geoBoundaries / Wikimedia Commons，许可 Public Domain，代表年份 2019。源文件：[China blank province map.svg](https://commons.wikimedia.org/wiki/File:China_blank_province_map.svg)。不将构建日期误当成行政区划年份。

原始元数据见 data/geojson/china-adm1-source.json，其中含固定快照下载链接；原始 GeoJSON 保存为 data/imports/china-adm1.geojson。执行 `node scripts/prepare-boundaries.mjs` 提取六个目标区域，保留几何原值、原始 shapeID/shapeName，添加中文名称与本地 regionId，输出 data/geojson/southwest-admin1.json。无手绘或 GCJ-02 坐标混用；GeoJSON 采用 WGS84 经纬度，与 OSM 底图一致。

该数据是低分辨率的省级概览边界，适合区域探索，不代表最新勘界或道路级精度；不包含市县级区划。地图显示年份及来源署名。川滇藏组合保留三个独立行政区，不将组合伪装成单一行政区。

## Phase 2 首批景点（2026-12-09）

公共 Overpass 主端点返回 406，镜像返回数据库服务错误。未把错误内容当成 POI 数据；查询留存于 data/imports/phase2-poi.overpassql，镜像错误响应为 phase2-overpass-error.html。当前采用 Wikidata 数据，**没有把它标注为 OSM 景点**。

scripts/import-pois.ps1 从对应 Wikipedia 页面确定 Wikidata 实体，再下载 Special:EntityData/Q….json。导入 P625 地球坐标，排除 deprecated，优先 preferred；不修改或编造经纬度。原始实体 JSON、修订 ID、源更新时间与获取日期均保留。Wikidata 结构化数据遵循 [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing)；自写简介与行政归属为编辑信息，不声称实时开放状态。

当前 38 条目录（原有 14 条 + 新增 24 条）详见 data/poi/README.md。例如[梅里雪山 Q1937211](https://www.wikidata.org/wiki/Q1937211)、[丽江古城 Q618394](https://www.wikidata.org/wiki/Q618394)、[虎跳峡 Q1460797](https://www.wikidata.org/wiki/Q1460797)。仅用于区域探索；未核验驾车入口，不能把山峰/湖心坐标直接用于道路路线。附近功能仅对已收录地点计算球面直线距离（200 km 范围），明确不代表行车距离或完整周边设施覆盖。

梅里雪山照片来自 [Wikimedia Commons 文件页](https://commons.wikimedia.org/wiki/File:59204-Meili-Snow-Mountains_(27958885584).jpg)，作者 xiquinhosilva，许可 [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)。原图不修改，详情内按容器裁剪显示，提供作者、来源、许可及裁剪说明；图片与许可元信息位于 apps/web/public/images/meili.jpg 和 data/poi/images.json。2026-12-10 为其他 37 个地点补充 Commons 实景照片，逐张核对场景、作者与许可；完整清单见 [照片署名表](../data/poi/PHOTO-CREDITS.md)。新增文件采用 Commons 约 960 px 缩略图、本地托管，保留原始 API 许可响应及文件哈希。CC BY-SA、CC BY 和公有领域信息按每张照片分别记录；未取得可用图片的自定义或在线地点保持占位。
