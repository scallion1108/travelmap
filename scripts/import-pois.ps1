$ErrorActionPreference = 'Stop'
$catalog = @(
  @('meili','梅里雪山','Meili_Snow_Mountains','nature','云南 · 迪庆德钦','横断山脉中的雪山群，地图标记为山体代表点。'),
  @('lijiang','丽江古城','Old_Town_of_Lijiang','old-town','云南 · 丽江','漫步古城街巷，探索纳西文化与传统建筑。'),
  @('tiger','虎跳峡','Tiger_Leaping_Gorge','nature','云南 · 迪庆 / 丽江','金沙江穿行于高山之间形成的峡谷。标记为峡谷代表点。'),
  @('shangrila','香格里拉','Shangri-La_City','culture','云南 · 迪庆','滇西北高原城市，可作为周边旅行的区域探索点。'),
  @('songzanlin','松赞林寺','Ganden_Sumtseling_Monastery','culture','云南 · 迪庆香格里拉','香格里拉的藏传佛教寺院建筑群。'),
  @('yulong','玉龙雪山','Jade_Dragon_Snow_Mountain','nature','云南 · 丽江','丽江北部的雪山山体，标记并非景区道路入口。'),
  @('lugu','泸沽湖','Lugu_Lake','lake','云南 / 四川','川滇交界的高原湖泊，标记为湖泊代表点。'),
  @('potala','布达拉宫','Potala_Palace','culture','西藏 · 拉萨','位于拉萨的宫堡建筑群。'),
  @('namtso','纳木错','Namtso','lake','西藏 · 拉萨 / 那曲','青藏高原湖泊，标记位于湖体代表位置。'),
  @('yam drok','羊卓雍错','Yamdrok_Lake','lake','西藏 · 山南','湖岸曲折的高原湖泊，标记不是观景台入口。'),
  @('siguniang','四姑娘山','Mount_Siguniang','nature','四川 · 阿坝','由多座山峰组成的山地景观，标记为山体代表点。'),
  @('jiuzhai','九寨沟','Jiuzhaigou','nature','四川 · 阿坝','以高山湖泊、瀑布和森林景观闻名的自然保护区域。'),
  @('yading','稻城亚丁','Yading','nature','四川 · 甘孜稻城','雪山与高山谷地构成的自然保护区。'),
  @('deqin','德钦','Deqin_County','culture','云南 · 迪庆','滇西北的高原县域探索点，非道路导航终点。')
)
$output = @()
foreach ($row in $catalog) {
  $pageUrl = 'https://en.wikipedia.org/wiki/' + $row[2]
  $html = (Invoke-WebRequest $pageUrl -TimeoutSec 25).Content
  $qid = [regex]::Match($html,'wikidata\.org/wiki/Special:EntityPage/(Q\d+)').Groups[1].Value
  if (-not $qid) { throw "Missing Wikidata ID: $($row[1])" }
  $rawPath = Join-Path $PSScriptRoot "../data/imports/$qid.json"
  Invoke-WebRequest "https://www.wikidata.org/wiki/Special:EntityData/$qid.json" -OutFile $rawPath -TimeoutSec 25
  $entity = (Get-Content $rawPath -Raw | ConvertFrom-Json).entities.$qid
  $claims = @($entity.claims.P625 | Where-Object { $_.rank -ne 'deprecated' -and $_.mainsnak.datavalue.value.globe -eq 'http://www.wikidata.org/entity/Q2' })
  $preferred = @($claims | Where-Object { $_.rank -eq 'preferred' })
  $claim = if ($preferred.Count) { $preferred[0] } else { $claims[0] }
  if (-not $claim) { throw "Missing Earth coordinate: $($row[1])" }
  $point = $claim.mainsnak.datavalue.value
  $output += [ordered]@{ id=$row[0].Replace(' ',''); name=$row[1]; coordinate=@{longitude=$point.longitude;latitude=$point.latitude;coordinateSystem='WGS84'}; category=$row[3];address=$row[4];description=$row[5];source='Wikidata';sourceId=$qid;sourceUrl="https://www.wikidata.org/wiki/$qid";sourceRevision=$entity.lastrevid;updatedAt=$entity.modified;fetchedAt='2026-12-09';coordinateRole='representative';license='CC0';image=$null }
  Write-Output "$($row[1]) $qid $($point.longitude), $($point.latitude)"
}
$catalogPath = Join-Path $PSScriptRoot '../data/poi/places.json'
# Preserve later additions when refreshing the original seed batch.
$existing = if (Test-Path -LiteralPath $catalogPath) { @(Get-Content -LiteralPath $catalogPath -Raw | ConvertFrom-Json) } else { @() }
$refreshedIds = @($output | ForEach-Object { $_.id })
$output += @($existing | Where-Object { $_.id -notin $refreshedIds })
$output | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $catalogPath -Encoding utf8
