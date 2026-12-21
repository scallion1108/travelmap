# 免费部署与分享

当前已准备 Render Web Service 配置，网页、57 张景点照片及高德 API 在同一个 HTTPS 域名下运行。无需数据库。部署完成前，127.0.0.1 仍然只能在本机访问。

## 首次发布

1. 在 [GitHub](https://github.com/new) 创建 `travelmap` 私有仓库，将项目源码上传至仓库根目录。不要把整个 ZIP 文件作为唯一文件上传；仓库根目录应直接包含 `package.json` 和 `render.yaml`。`.env`、日志、node_modules、本机备份和测试截图不要上传。
2. 使用 GitHub 登录 [Render](https://dashboard.render.com)，授权它读取这一份私有仓库。
3. 选择 **New → Blueprint**，连接仓库，读取根目录的 `render.yaml`。确认仅创建一个 **Free Web Service**，不创建数据库或付费服务。默认地区为 Singapore。
4. 在提示输入的 `AMAP_WEB_SERVICE_KEY` 中填写高德 **Web 服务 Key**。这是服务器环境变量；不要写进代码、仓库或任何 `VITE_` 变量，也不要发到聊天里。若希望先不启用高德，可使用下面的手动配置方式，不添加该变量。
5. 创建并等待构建与健康检查完成。成功后，Render 会给出 `https://实际服务名.onrender.com`，将这个真实地址分享给朋友。

如果采用 **New → Web Service** 手动部署，配置如下：

| 设置 | 值 |
| --- | --- |
| Runtime | Node |
| Root Directory | 留空（仓库根目录） |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/healthz` |
| Instance Type | Free |
| NODE_VERSION | `24.21.0`（与本机验证版本一致） |
| NODE_ENV | `production` |
| HOST | `0.0.0.0` |
| AMAP_WEB_SERVICE_KEY | 仅在 Render 环境变量内填写 |

无需设置 PORT，使用平台注入的监听端口。仓库无需公开。使用 Git 推送或 GitHub Desktop 时，请先确认待上传文件列表；可运行 `python scripts/package-deploy.py` 生成按白名单筛选的源码包 `release/travelmap-deploy.zip` 作为上传来源。

## 发布验证

- `/healthz` 返回 `ok`，首页和直接刷新页面可打开。
- `/api/places/status` 返回是否已配置高德，不会返回密钥。
- 搜索本地景点、查看图片、添加行程与收藏、刷新恢复都正常。
- 配置高德后，实际测试一次地点搜索与驾车路线；若失败，以线上接口错误为准排查权限、配额或网络。公开用户使用的是同一个服务器 Key 的配额。
- 不存在的图片返回 404；`.env`、`.git` 和源码文件不能从静态服务读取。

## 数据和免费方案边界

启用账号时，在 Render 设置构建变量 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_PUBLISHABLE_KEY`，仅使用公开密钥。按 [账号配置](accounts.md) 应用数据库迁移，配置正式域名与验证、重置回跳地址，并重新构建。公开注册和密码重置需要配置自定义 SMTP，默认邮件服务仅向团队成员发信。

登录后自动同步账号内的旅行规划。游客行程、照片及相册留在当前浏览器。本地和线上站点使用独立存储，游客可在原站登录后选择导入行程，或通过备份迁移。请勿公开私人备份。

分享具体路线请使用“我的行程 → 分享行程 → 生成分享链接”。链接携带压缩行程快照，不需要数据库；朋友打开后只读查看多日路线，点击“保存为我的行程”才保存独立副本。原计划后续修改不会更新旧链接。链接可能较长，需完整发送；详情见 README 的“分享行程”。

Render Free 在连续 15 分钟无请求后休眠，再次打开可能需要约一分钟唤醒；免费额度也有运行时长、流量和构建限制，适合个人体验，不保证持续在线。平台政策可能调整，以创建时的 Free 配置和官方说明为准。托管平台免费不代表高德 API 没有额度限制。国内实际访问速度需在上线后测试。

参考：[Render 免费说明](https://render.com/docs/free)、[Web Service](https://render.com/docs/web-services)、[Blueprint 配置](https://render.com/docs/blueprint-spec)、[Node 版本设置](https://render.com/docs/node-version)。

## 本机验证生产版本

```powershell
npm ci
npm run build
$env:HOST = '127.0.0.1'
$env:PORT = '3001'
npm start
```

打开 `http://127.0.0.1:3001/`。生产入口只提供 `apps/web/dist` 静态文件，复用现有高德服务与限流。开发预览 `npm run dev` 继续使用 5173 端口。
