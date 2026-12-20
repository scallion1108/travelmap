import importlib.util,sys,json,re,html,urllib.parse
from pathlib import Path
s=importlib.util.spec_from_file_location('stage',Path(__file__).with_name('stage-outdoor.py'));a=importlib.util.module_from_spec(s);s.loader.exec_module(a);c=a.c;R=a.R
def fetch():
    url='https://nominatim.openstreetmap.org/lookup?osm_ids=W404209578&format=jsonv2&accept-language=zh'
    c.write(R/'osm-moshi-lookup.json',json.loads(c.fetch(url)))
    for id,slug in [('lianbaoyeze','green-and-brown-mountains-under-white-clouds-during-daytime-svpLl7ByHRI'),('moshi','several-saddled-horses-and-ponies-resting-in-a-rocky-landscape-HRqbDWGAxj0')]:
        data=c.fetch('https://unsplash.com/photos/'+slug).decode();(R/(id+'-unsplash.html')).write_text(data,encoding='utf-8')
        match=re.search(r'<meta[^>]+property="og:image"[^>]+content="([^"]+)',data)
        if not match:match=re.search(r'<meta[^>]+content="([^"]+)"[^>]+property="og:image"',data)
        print(id,html.unescape(match[1]) if match else 'no image',flush=True)
if __name__=='__main__':fetch()
