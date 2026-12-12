"""Build the local city index from GeoNames cities15000.zip and admin1CodesASCII.txt.

Download both to release/ from https://download.geonames.org/export/dump/
GeoNames CC BY 4.0. Attribution is included in FootprintDialog.
"""
from pathlib import Path
from zipfile import ZipFile
import json
import re

base=Path(__file__).resolve().parents[1]
source=base/'release'
out=base/'data/geojson'
provinces=dict(zip('Anhui Zhejiang Jiangxi Jiangsu Jilin Qinghai Fujian Heilongjiang Henan Hebei Hunan Hubei Xinjiang Tibet Gansu Guangxi Guangdong Guizhou Liaoning Inner_Mongolia Ningxia Beijing Shanghai Shanxi Shandong Shaanxi Tianjin Yunnan Hainan Sichuan Chongqing'.split(),
                   '安徽 浙江 江西 江苏 吉林 青海 福建 黑龙江 河南 河北 湖南 湖北 新疆 西藏 甘肃 广西 广东 贵州 辽宁 内蒙古 宁夏 北京 上海 山西 山东 陕西 天津 云南 海南 四川 重庆'.split(),strict=True))
provinces['Guangzhou']='广东'
special={'TW':'台湾','HK':'香港','MO':'澳门'}
provinces.update(Taiwan='台湾',Macau='澳门',Hong_Kong='香港')
shapes=json.loads((base/'data/imports/china-adm1.geojson').read_text(encoding='utf-8-sig'))
polygons=[]
for feature in shapes['features']:
    geom=feature['geometry']
    name=next(cn for en,cn in provinces.items() if feature['properties']['shapeName'].startswith(en.replace('_',' ')+' '))
    for poly in ([geom['coordinates']] if geom['type']=='Polygon' else geom['coordinates']):
        polygons.append([name,[[[round(x,4),round(y,4)] for x,y in ring] for ring in poly]])
(out/'footprint-provinces.json').write_text(json.dumps(polygons,ensure_ascii=False,separators=(',',':')),encoding='utf8')

regions={}
for line in (source/'admin1CodesASCII.txt').read_text(encoding='utf8').splitlines():
    code,name,*_=line.split('\t')
    regions[code]=provinces.get(name.replace(' ','_'),name) if code.startswith('CN.') else name
result=[]
seats={}
archive=source/'geo-cities.zip'
with ZipFile(archive) as z:
    for line in z.read('cities15000.txt').decode('utf8').splitlines():
        f=line.split('\t')
        if f[7] in ('PPLX','PPLH','PPLQ'):continue
        country=f[8]
        region=special.get(country) or regions.get(country+'.'+f[10],'')
        city=f[1]
        if country in ('CN','JP','TW','HK','MO'):
            aliases=[a for a in f[3].split(',') if re.fullmatch('[一-龥]{2,9}',a)]
            city=next((a for a in aliases if a.endswith('市')),next(iter(aliases),city))
            if region in ('北京','上海','重庆','天津','香港','澳门'):city=region
        # Aggregate Chinese towns under the corresponding prefecture seat
        # when both settlement records have the same ADM2 code.
        code=f[11] if country=='CN' and len(f[11])==4 else ''
        if code and f[7] in ('PPLA','PPLA2','PPLC'):
            seats[code]=city
        result.append([round(float(f[5]),3),round(float(f[4]),3),country,region,city,code])
for row in result:
    code=row.pop()
    if code in seats:row[4]=seats[code]
assert len(result)>20000
(out/'footprint-cities.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(result),'cities',len(polygons),'polygons')
