import importlib.util, sys, concurrent.futures, urllib.parse
from pathlib import Path
s=importlib.util.spec_from_file_location('r',Path(__file__).with_name('research-outdoor.py')); r=importlib.util.module_from_spec(s); s.loader.exec_module(r)
c=r.c; R=r.R
def photos():
    queries=['intitle:莲宝','Lianbaoyeze','intitle:措普','Cuopu','intitle:墨石','Moshi park','intitle:巴拉格宗','Balagezong','intitle:南极洛','intitle:南姐洛','Nanjiluo','intitle:岗云','Gang spruce','Gangyun','intitle:索松','intitle:黎明','intitle:来古','intitle:鲁朗']
    for i,q in enumerate(queries):
        p=R/f'extra-photo-{i}.json'
        if p.exists(): result=c.read(p)
        else:
            result=c.api('commons.wikimedia.org',action='query',list='search',srsearch=q,srnamespace=6,srlimit=12);result['_query']=q;c.write(p,result)
        print(q,[x['title'] for x in result.get('query',{}).get('search',[])],flush=True)
def entities():
    for name in r.NAMES:
        p=R/(name+'.json')
        if not p.exists():continue
        for x in c.read(p).get('www.wikidata.org',{}).get('search',[])[:1]:
            e=c.entity(x['id']); coords=[x['mainsnak']['datavalue']['value'] for x in c.claims(e,'P625')]; pics=[x['mainsnak']['datavalue']['value'] for x in c.claims(e,'P18')]
            print(name,e['id'],coords,pics,flush=True)
def osm():
    query='[out:json][timeout:90];nwr["name"~"毕棚沟|达古|莲宝叶则|花湖|措普|木格措|塔公草原|墨石公园|纳帕海|巴拉格宗|白水台|雨崩|飞来寺|明永|南极洛|南姐洛|千龟山|然乌湖|来古|米堆|鲁朗林海|色季拉|雅鲁藏布大峡谷|索松|岗云|岗乡"](25,90,35,105);out center meta;'
    for host in ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter']:
        try:
            data=c.fetch(host+'?'+urllib.parse.urlencode({'data':query}));(R/'osm-candidates.json').write_bytes(data);print('OSM saved',len(data));return
        except Exception as e:print(e,flush=True)
def openverse():
    import json
    for q in ['Lianbaoyeze','Cuopu','Moshi park','Balagezong','Nanjiluo','Gangyun','Gang spruce','Yubeng','Liming Yunnan','Suosong']:
        try:
            data=json.loads(c.fetch('https://api.openverse.org/v1/images/?'+urllib.parse.urlencode({'q':q,'page_size':10})))
            c.write(R/('openverse-'+q.replace(' ','-')+'.json'),data)
            print(q,[(x['title'],x['license'],x['foreign_landing_url']) for x in data.get('results',[])],flush=True)
        except Exception as e: print(q,e,flush=True)
def nominatim():
    import json,time
    for q in r.NAMES:
        path=R/('osm-'+q+'.json')
        try:
            if path.exists(): data=c.read(path)
            else:
                data=json.loads(c.fetch('https://nominatim.openstreetmap.org/search?'+urllib.parse.urlencode({'q':q,'format':'jsonv2','limit':3,'countrycodes':'cn','accept-language':'zh','extratags':1})))
                c.write(path,data);time.sleep(1.1)
            print(q,[(x['osm_type'],x['osm_id'],x['lat'],x['lon'],x['display_name']) for x in data],flush=True)
        except Exception as e:print(q,e,flush=True)
def pages():
    result=c.api('zh.wikipedia.org',action='query',titles='|'.join(r.NAMES),prop='pageprops|coordinates',redirects=1,converttitles=1)
    c.write(R/'zh-pages.json',result)
    for p in result.get('query',{}).get('pages',{}).values():print(p['title'],p.get('pageprops',{}).get('wikibase_item'),p.get('coordinates'),flush=True)
def targeted():
    qs=['"雨崩" filetype:bitmap','"Balage" filetype:bitmap','"巴拉" filetype:bitmap','"措普" filetype:bitmap','"Tsopu" filetype:bitmap','"八美" filetype:bitmap','"Moshi" China filetype:bitmap','"莲宝叶则" filetype:bitmap','"Lianbao" filetype:bitmap','"Gangxiang" filetype:bitmap','"岗乡" filetype:bitmap','"索松" filetype:bitmap','"色季拉" filetype:bitmap','"Sejila" filetype:bitmap','"千龟" filetype:bitmap','"Liming" Yunnan filetype:bitmap']
    for i,q in enumerate(qs):
        path=R/f'target-photo-{i}.json'
        try:
            if path.exists():result=c.read(path)
            else:
                result=c.api('commons.wikimedia.org',action='query',list='search',srsearch=q,srnamespace=6,srlimit=20);result['_query']=q;c.write(path,result)
            print(q,[x['title'] for x in result.get('query',{}).get('search',[])],flush=True)
        except Exception as e: print(q,e,flush=True)
def nomimore():
    import json,time
    queries=['措普湖','Cuopu Lake','雨崩','Yubeng','黎明 千龟山','Qian Gui Shan','鲁朗观景台','色季拉山口','Sejila Pass','岗云杉林 波密','岗乡自然保护区','雅鲁藏布大峡谷游客中心','飞来寺观景台']
    for q in queries:
        path=R/('osm-extra-'+q.replace(' ','-')+'.json')
        try:
            if path.exists():data=c.read(path)
            else:
                data=json.loads(c.fetch('https://nominatim.openstreetmap.org/search?'+urllib.parse.urlencode({'q':q,'format':'jsonv2','limit':4,'viewbox':'90,35,105,25','bounded':1,'accept-language':'zh','extratags':1})))
                c.write(path,data);time.sleep(1.1)
            print(q,[(x['osm_type'],x['osm_id'],x['lat'],x['lon'],x['display_name']) for x in data],flush=True)
        except Exception as e:print(q,e,flush=True)
def photometa():
    titles=['毕棚沟.jpg','达古冰川.jpg','若尔盖花湖-错热洼坚Cuorewajian Lake - panoramio.jpg','木格措湖 - panoramio.jpg','塔公草原 - panoramio.jpg','纳帕海 - 2025-05-07 03.jpg','1 baishuitai 2018 aerial pano 2018.jpg','Meili Snow Mountain at Dusk.jpg','德钦县飞来寺1.jpg','Mingyong Glacier.jpg','然乌湖 2013 (9527239709).jpg','来古冰川.jpg','Tibet Midui Glacier,Autumn colour.jpg','鲁朗林海.jpg','Yarlung Zangpo Grand Canyon, Tibet.jpg']
    result=c.api('commons.wikimedia.org',action='query',titles='|'.join('File:'+x for x in titles),prop='imageinfo',iiprop='url|extmetadata|size|sha1|mime',iiurlwidth=960,redirects=1)
    c.write(R/'photo-metadata.json',result)
    for p in result.get('query',{}).get('pages',{}).values():
        info=p.get('imageinfo',[{}])[0];m={k:c.clean(v['value']) for k,v in info.get('extmetadata',{}).items()};print(p['title'],{k:m.get(k) for k in ['Artist','LicenseShortName','GPSLatitude','GPSLongitude','ImageDescription']},flush=True)
if __name__=='__main__': {'photos':photos,'entities':entities,'osm':osm,'openverse':openverse,'nominatim':nominatim,'pages':pages,'targeted':targeted,'nomimore':nomimore,'photometa':photometa}[sys.argv[1]]()
