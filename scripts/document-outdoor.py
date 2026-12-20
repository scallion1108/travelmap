import runpy
d=runpy.run_path('scripts/research-outdoor.py');c=d['c'];root=c.ROOT
p=c.read(root/'data/poi/places.json');imgs=c.read(root/'data/poi/images.json');rows=c.read(root/'data/poi/outdoor-additions.json')
lines=['# 本地户外景点扩充记录','', '核验日期：2026-12-11。仅本地修改，未提交远程、未部署，线上仍为 0.1。','', '本次新增 24 条，总计 62 条。新增 19 张对应地点或所在景观区域的实景照片；5 条尚缺已核验可复用的配图，明确显示占位。','', '坐标均保留 WGS84 来源，核验为地名和代表位置匹配，不代表实测精度或已确认驾车入口。南极洛采用村落点；来古采用冰川群内雅隆冰川代表点；黎明采用千龟山步道；岗云采用售票处。原有 38 条 ID、坐标不变。','', 'OSM 提取记录遵循 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)，© OpenStreetMap 贡献者；Wikidata 数据为 CC0。原始检索记录位于 data/imports/outdoor-expansion/。未采用检索结果中的同名错误地点。','', '| 景点 | 经度，纬度 | 坐标来源 | 配图 |','|---|---|---|---|']
for x in rows:
    im=imgs.get(x['id']);pt=x['coordinate'];lines.append(f"| {x['name']} | {pt['longitude']:.7f}, {pt['latitude']:.7f} | [{x['source']}]({x['sourceUrl']}) | "+(f"[{im['license']}]({im['sourceUrl']})" if im else '待补授权实景照片')+' |')
lines+=['','配图说明：岗云杉林使用岗乡自然保护区景观照，非售票处照片；色季拉使用所在山地景观；照片不代表实时天气、开放状态或具体入口。','', '待补照片：措普沟、巴拉格宗、南极洛、老君山黎明景区、索松村。已查 Commons、Openverse、Unsplash 及中英文别名，未把无明确许可或地点不符的图片混入。详见 pending-photos.json。']
(root/'data/poi/OUTDOOR-REVIEW.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')
credits=['# 景点照片署名表','','截至 2026-12-11：57 张实景照片，5 个地点待补图。照片各自许可继续适用；网站展示采用 CSS 裁剪。原始来源、下载地址和 SHA-256 见 images.json。','','| 地点 | 作者 | 许可 | 来源 |','|---|---|---|---|']
for x in p:
    im=imgs.get(x['id'])
    if im:credits.append(f"| {x['name']} | {im['author'].replace('|','/')} | [{im['license']}]({im['licenseUrl']}) | [照片来源]({im['sourceUrl']}) |")
(root/'data/poi/PHOTO-CREDITS.md').write_text('\n'.join(credits)+'\n',encoding='utf-8')
for file in ['README.md','data/poi/README.md','docs/data-sources.md']:
    path=root/file;text=path.read_text(encoding='utf-8-sig');note='\n> 2026-12-11 本地更新：目录现为 62 个地点，57 张实景照片；新增 24 个户外地点，其中 5 个仍待补授权配图。坐标核验范围、来源及待补项见 '+('[户外景点核验记录](data/poi/OUTDOOR-REVIEW.md)' if file=='README.md' else '[户外景点核验记录](OUTDOOR-REVIEW.md)' if file.startswith('data/') else '[户外景点核验记录](../data/poi/OUTDOOR-REVIEW.md)')+'。以下旧数量为历史记录。本次未上线。\n'
    first,rest=text.split('\n',1);path.write_text(first+'\n'+note+'\n'+rest,encoding='utf-8')
