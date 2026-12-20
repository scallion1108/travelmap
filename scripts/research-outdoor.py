"""Cache public source evidence for the local outdoor catalog review."""
import importlib.util, json, sys, concurrent.futures
from pathlib import Path
spec=importlib.util.spec_from_file_location('catalog', Path(__file__).with_name('expand-poi-catalog.py'))
c=importlib.util.module_from_spec(spec); spec.loader.exec_module(c)
R=c.ROOT/'data/imports/outdoor-expansion'; R.mkdir(exist_ok=True)
NAMES=['毕棚沟','达古冰川','莲宝叶则','若尔盖花湖','措普沟','木格措','塔公草原','墨石公园','纳帕海','巴拉格宗','白水台','雨崩村','飞来寺','明永冰川','南极洛','老君山黎明','然乌湖','来古冰川','米堆冰川','鲁朗林海','色季拉山','雅鲁藏布大峡谷','索松村','岗云杉林']
def work(name):
    path=R/(name+'.json')
    if path.exists(): return name,c.read(path)
    result={}
    for host,params in [('www.wikidata.org',dict(action='wbsearchentities',search=name,language='zh',limit=4)),('commons.wikimedia.org',dict(action='query',list='search',srsearch=name,srnamespace=6,srlimit=6))]:
        try: result[host]=c.api(host,**params)
        except Exception as e: result[host]={'error':str(e)}
    c.write(path,result)
    return name,result
def summary():
    for name in NAMES:
        path=R/(name+'.json')
        if not path.exists(): continue
        r=c.read(path)
        print(name,[(x['id'],x.get('label')) for x in r.get('www.wikidata.org',{}).get('search',[])],[x['title'] for x in r.get('commons.wikimedia.org',{}).get('query',{}).get('search',[])][:4])
if __name__=='__main__' and len(sys.argv)>1 and sys.argv[1]=='summary': summary()
elif __name__=='__main__':
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        for name,r in pool.map(work,NAMES):
            print(name, 'cached',flush=True)
