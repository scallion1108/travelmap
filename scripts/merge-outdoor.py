"""Merge reviewed, source-backed outdoor places locally; never deploys."""
import importlib.util,json
from pathlib import Path
s=importlib.util.spec_from_file_location('a',Path(__file__).with_name('stage-outdoor.py'));a=importlib.util.module_from_spec(s);s.loader.exec_module(a);c=a.c;R=a.R
# id, label, region, description, evidence filename/QID, exact OSM ID
ROWS=[
('bipenggou','毕棚沟','四川 · 阿坝理县','雪山、森林与高山湖泊相间的山谷。标记为景区代表位置。','osm-毕棚沟',991876694),
('dagu','达古冰川','四川 · 阿坝黑水','高山冰川与雪峰景观。标记为冰川代表位置，游览以景区开放范围为准。','Q28799713',0),
('lianbaoyeze','莲宝叶则','四川 · 阿坝阿坝县','岩石峰群与高山海子。标记为景区游客中心，不是青海年保玉则。','osm-莲宝叶则',1009964556),
('huahu','若尔盖花湖','四川 · 阿坝若尔盖','草原湿地与湖泊栈道。标记为花湖景区代表位置。','osm-若尔盖花湖',1092139491),
('cuopugou','措普沟','四川 · 甘孜巴塘','雪山、森林与措普湖相映。标记为湖区代表位置，不是德格的同名河沟。','osm-extra-措普湖',9171043),
('mugecuo','木格措','四川 · 甘孜康定','群山环抱的高原湖泊，周边分布森林与溪流。','Q11093043',0),
('tagong','塔公草原','四川 · 甘孜康定','开阔草原与远山景观。标记为草原代表位置。','osm-塔公草原',21297744),
('moshi','墨石公园','四川 · 甘孜道孚','八美附近的灰黑色石林地貌，可沿景区步道观景。','osm-moshi-lookup',404209578),
('napahai','纳帕海','云南 · 迪庆香格里拉','季节性高原湿地，草甸与水面随季节变化。','Q16935582',0),
('balagezong','巴拉格宗','云南 · 迪庆香格里拉','高山峡谷与森林景观。标记为峡谷栈道附近的景点位置。','osm-巴拉格宗',2949524785),
('baishuitai','白水台','云南 · 迪庆香格里拉','白色钙华台地层层铺展，清澈水池错落其间。','Q4848697',0),
('yubeng','雨崩村','云南 · 迪庆德钦','梅里雪山脚下的山间村落。标记为雨崩下村；周边徒步线路需另查开放情况。','osm-extra-雨崩',1693407321),
('feilaisi','飞来寺观景台','云南 · 迪庆德钦','面向梅里雪山群峰的观景平台，位于飞来寺村西侧。','osm-extra-飞来寺观景台',3154070663),
('mingyong','明永冰川','云南 · 迪庆德钦','梅里雪山的冰川景观。标记为冰川代表位置，不是驾车入口。','Q6864865',0),
('nanjiluo','南极洛（南姐洛）','云南 · 迪庆德钦','高山湖泊与森林区域。标记为南极洛村落位置，并非湖区入口；入山及开放范围须向当地确认。','osm-南极洛',9411375289),
('liming','老君山黎明景区','云南 · 丽江玉龙','以千龟山丹霞地貌为特色。标记为千龟山步行栈道代表位置，不是机动车入口。','osm-extra-黎明-千龟山',242005229),
('ranwu','然乌湖','西藏 · 昌都八宿','川藏沿线的高原湖泊，雪山与湖岸相映。标记为湖区代表位置。','Q15938428',0),
('laigu','来古冰川','西藏 · 昌都八宿周边','然乌湖附近的冰川群。标记为雅隆冰川代表位置；仅在获准开放区域游览。','osm-来古冰川',828498226),
('midui','米堆冰川','西藏 · 林芝波密','冰川、山谷与森林组成的景观。标记为景点代表位置。','Q17032062',0),
('lulang','鲁朗林海','西藏 · 林芝巴宜','山间森林与草甸层叠展开。标记为鲁朗林海观景台。','osm-extra-鲁朗观景台',3017481143),
('sejila','色季拉山口','西藏 · 林芝巴宜','林芝与鲁朗之间的山口，晴好天气可远眺南迦巴瓦峰。','osm-sejila',298164816),
('yarlung-canyon','雅鲁藏布大峡谷景区','西藏 · 林芝米林','峡谷江流与雪山景观。标记为派镇游客中心，游览限正式开放区域。','osm-extra-雅鲁藏布大峡谷游客中心',13019156374),
('suosong','索松村','西藏 · 林芝米林','峡谷北岸的村落，可欣赏江谷与南迦巴瓦山景。','osm-索松村',3110820788),
('gangyun','岗云杉林','西藏 · 林芝波密','岗乡自然保护区的云杉林景观。标记为地图记录的售票处，出行前确认当前入口。','osm-extra-岗云杉林-波密',3632469958)]
def merge():
    places=c.read(c.ROOT/'data/poi/places.json');images=c.read(c.ROOT/'data/poi/images.json');new=[]
    for id,name,address,description,evidence,osmid in ROWS:
        p=dict(id=id,name=name,address=address,description=description,category='viewpoint' if id in ['feilaisi','sejila','lulang'] else 'lake' if id in ['huahu','mugecuo','napahai','ranwu'] else 'nature',coordinateRole='representative',fetchedAt='2026-12-11',image=None)
        if evidence.startswith('Q'):
            e=c.entity(evidence);pt=c.claims(e,'P625')[0]['mainsnak']['datavalue']['value'];p.update(coordinate={'longitude':pt['longitude'],'latitude':pt['latitude'],'coordinateSystem':'WGS84'},source='Wikidata',sourceId=evidence,sourceUrl='https://www.wikidata.org/wiki/'+evidence,sourceRevision=e['lastrevid'],updatedAt=e['modified'],license='CC0')
        else:
            e=next(x for x in c.read(R/(evidence+'.json')) if x['osm_id']==osmid);p.update(coordinate={'longitude':float(e['lon']),'latitude':float(e['lat']),'coordinateSystem':'WGS84'},source='OpenStreetMap',sourceId=f"{e['osm_type']}/{osmid}",sourceUrl=f"https://www.openstreetmap.org/{e['osm_type']}/{osmid}",updatedAt='2026-12-11',license='ODbL-1.0',coordinateEvidence='data/imports/outdoor-expansion/'+evidence+'.json')
        new.append(p)
    ids={p['id'] for p in new};places=[p for p in places if p['id'] not in ids]+new
    images.update(c.read(R/'approved-images.json'))
    if (R/'unsplash-images.json').exists():images.update(c.read(R/'unsplash-images.json'))
    c.write(c.ROOT/'data/poi/places.json',places);c.write(c.ROOT/'data/poi/images.json',images);c.write(c.ROOT/'data/poi/outdoor-additions.json',new)
    pending=[{'id':p['id'],'name':p['name'],'reason':'尚未找到已核验可复用的对应实景照片'} for p in new if p['id'] not in images];c.write(c.ROOT/'data/poi/pending-photos.json',pending)
    print('Places',len(places),'photos',len(images),'pending',pending)
if __name__=='__main__':merge()
