# TravelMap Node 服务

已实现高德地点搜索、地址反查、驾车路线代理与限流；`AMAP_WEB_SERVICE_KEY` 仅在服务端读取。`npm run dev:api` 运行本机 API，`npm start` 使用 production.ts 同时提供已构建网页与 API。健康检查为 `/healthz`，静态根目录限定为 apps/web/dist。部署说明见 [deployment.md](../../docs/deployment.md)。

旅行计划和收藏仍使用浏览器本机存储，目前不运行数据库或账户服务。
