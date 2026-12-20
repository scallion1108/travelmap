import importlib.util, json, hashlib, sys, time, urllib.parse
from pathlib import Path
s=importlib.util.spec_from_file_location('r',Path(__file__).with_name('research-outdoor.py'));r=importlib.util.module_from_spec(s);s.loader.exec_module(r);c=r.c;R=r.R
PHOTOS={'bipenggou':'毕棚沟.jpg','dagu':'达古冰川.jpg','huahu':'若尔盖花湖-错热洼坚Cuorewajian Lake - panoramio.jpg','mugecuo':'木格措湖 - panoramio.jpg','tagong':'塔公草原 - panoramio.jpg','napahai':'纳帕海 - 2025-05-07 03.jpg','baishuitai':'1 baishuitai 2018 aerial pano 2018.jpg','yubeng':'Deqen, Yunnan, China - panoramio (13).jpg','feilaisi':'梅里雪山飞来寺观景台 - 2025-05-10.jpg','mingyong':'Mingyong Glacier.jpg','ranwu':'然乌湖 2013 (9527239709).jpg','laigu':'来古冰川.jpg','midui':'Tibet Midui Glacier,Autumn colour.jpg','lulang':'鲁朗林海.jpg','sejila':'西藏林芝-色季拉山 - panoramio.jpg','yarlung-canyon':'雅鲁藏布大峡谷 - panoramio.jpg','gangyun':'Landscape, Gangxiang Nature Reserve, Tibet.jpg'}
def metadata():
    old=c.read(R/'photo-metadata.json')['query']['pages'];have={x['title']:x for x in old.values()}
    needed=['File:'+t for t in PHOTOS.values() if 'File:'+t not in have]
    result=c.api('commons.wikimedia.org',action='query',titles='|'.join(needed),prop='imageinfo',iiprop='url|extmetadata|size|sha1|mime',iiurlwidth=960,redirects=1)
    have.update({p['title']:p for p in result['query']['pages'].values()});c.write(R/'selected-photo-metadata.json',have)
    for id,t in PHOTOS.items():
        m=have['File:'+t]['imageinfo'][0]['extmetadata'];print(id,{k:c.clean(str(m.get(k,{}).get('value',''))) for k in ['LicenseShortName','GPSLatitude','GPSLongitude','ImageDescription']},flush=True)
def download():
    have=c.read(R/'selected-photo-metadata.json');approved={}
    for id,t in PHOTOS.items():
        info=have['File:'+t]['imageinfo'][0];m={k:c.clean(str(v['value'])) for k,v in info['extmetadata'].items()}
        assert m['LicenseShortName'].startswith('CC BY') and m['Artist']
        target=c.ROOT/'apps/web/public/images'/f'{id}.jpg';url=info.get('thumburl',info['url'])
        if not target.exists():target.write_bytes(c.fetch(url));time.sleep(2)
        assert target.read_bytes()[:3]==bytes.fromhex('ffd8ff')
        approved[id]={'url':f'/images/{id}.jpg','originalUrl':info['url'],'downloadUrl':url,'commonsTitle':'File:'+t,'author':m['Artist'],'license':m['LicenseShortName'],'licenseUrl':m['LicenseUrl'],'sourceUrl':info['descriptionurl'],'verifiedAt':'2026-12-11','sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'description':m.get('ImageDescription',''),'changes':'Source thumbnail unchanged; cropped for display with CSS object-fit.'}
        c.write(R/'approved-images.json',approved);print(id,'saved',flush=True)
if __name__=='__main__':{'metadata':metadata,'download':download}[sys.argv[1]]()
