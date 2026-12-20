import runpy,hashlib
d=runpy.run_path('scripts/research-outdoor.py');c=d['c'];R=d['R'];images={}
for id,photo,author,slug in [('lianbaoyeze','photo-1628097353468-6207f2386d31','Zongnan Bao','green-and-brown-mountains-under-white-clouds-during-daytime-svpLl7ByHRI'),('moshi','photo-1782317341238-05d19b57e94e','Ahab Sun','several-saddled-horses-and-ponies-resting-in-a-rocky-landscape-HRqbDWGAxj0')]:
    url=f'https://images.unsplash.com/{photo}?fm=jpg&w=960&q=85&fit=max';target=c.ROOT/'apps/web/public/images'/f'{id}.jpg'
    if not target.exists():target.write_bytes(c.fetch(url))
    assert target.read_bytes()[:3]==bytes.fromhex('ffd8ff')
    images[id]={'url':f'/images/{id}.jpg','originalUrl':f'https://images.unsplash.com/{photo}','downloadUrl':url,'author':author,'license':'Unsplash License','licenseUrl':'https://unsplash.com/license','sourceUrl':'https://unsplash.com/photos/'+slug,'verifiedAt':'2026-12-11','sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'changes':'Downloaded as 960px JPEG; cropped for display with CSS object-fit.'}
    c.write(R/'unsplash-images.json',images);print(id,'saved',flush=True)
