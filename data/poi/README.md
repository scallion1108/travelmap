# 景点数据

> 0.2 景点更新：目录现为 62 个地点，57 张实景照片；新增 24 个户外地点，其中 5 个仍待补授权配图。坐标核验范围、来源及待补项见 [户外景点核验记录](OUTDOOR-REVIEW.md)。以下旧数量为历史记录。


places.json 当前包含 38 个地点：原有 14 个 + 2026-12-10 新增 24 个。坐标来自 Wikidata 实体的非弃用 P625 Earth 坐标（优先 preferred rank），原始实体 JSON 保存在 data/imports/Q*.json。各条记录保留 sourceId、sourceRevision、updatedAt、fetchedAt。Wikidata 结构化数据为 CC0；照片遵循各自许可。

梅里雪山、丽江古城、虎跳峡、香格里拉、松赞林寺、玉龙雪山、泸沽湖、布达拉宫、纳木错、羊卓雍错、四姑娘山、九寨沟、稻城亚丁、德钦。所有坐标属于地点代表位置，未核验停车场/景区入口；未确认的地点（如飞来寺）暂未收录，不能用猜测坐标补齐。

新增地点：

- 云南（10）：大理古城、洱海、苍山、崇圣寺三塔、沙溪古镇、束河古镇、黑龙潭公园、普达措国家公园、石林风景区、红河哈尼梯田。
- 四川（8）：黄龙风景区、峨眉山、乐山大佛、武侯祠、都江堰水利工程、海螺沟、贡嘎山、杜甫草堂。
- 西藏（6）：大昭寺、哲蚌寺、色拉寺、扎什伦布寺、甘丹寺、巴松措。

38 个地点均配有实际景点照片，使用 Wikimedia Commons 开放许可或公有领域图片，本地静态托管于 apps/web/public/images/。新增图片采用约 960 px 宽的 Commons 缩略图，未经本项目再次编辑；界面会按容器裁剪显示。images.json 记录文件来源、作者、许可、核验日期、改动说明，新照片另保留原始文件 SHA-1 和本地文件 SHA-256。完整署名表见 [PHOTO-CREDITS.md](PHOTO-CREDITS.md)，原始许可响应见 data/imports/catalog-expansion/photo-*.json。照片文件仍适用各自许可，包括 CC BY-SA 的相同方式共享条款，不因应用代码许可而改变。

旧地点收藏和路线快照缺图时，按稳定 ID + 来源实体补充目录照片，保留用户保存的名称、坐标和行程。自定义点和在线地点没有匹配授权图时继续显示占位，不借用其他景点照片。

维护流程：编辑 catalog-additions.json 后运行 `python scripts/expand-poi-catalog.py entities` 和 `python scripts/expand-poi-catalog.py photos`，结果暂存在 data/imports/catalog-expansion/；核对实体名称、独立坐标、照片内容及许可后再合并到正式 places.json / images.json。photo-selections.json 保存人工替换选图，`node scripts/review-poi-photos.mjs` 可在本地预览服务启动后生成核对图。暂存脚本不会直接覆盖正式目录；原始 14 点导入脚本保留后来新增记录。

本次校验发现英文 Shuhe 页面重定向至丽江古城，改用束河独立实体 Q15922612；苍山使用 Q844493。青城山候选实体坐标与页面地理位置冲突，未纳入本次目录。纳木错与甘丹寺的首选图缺少机器可读署名，改选署名齐全的文件。来源与许可规则见 ../../docs/data-sources.md。
