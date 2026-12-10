"""Stage sourced POIs and Commons photos; publishing is a separate review step.

python scripts/expand-poi-catalog.py entities
python scripts/expand-poi-catalog.py photos
Network reads use Wikimedia's public APIs. Existing POI IDs/coordinates are kept.
"""
import concurrent.futures
import hashlib
import html
import json
from pathlib import Path
import re
import sys
import time
import urllib.parse
import urllib.request
import urllib.error

sys.stdout.reconfigure(encoding='utf-8')
ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / 'data/imports/catalog-expansion'
RAW.mkdir(parents=True, exist_ok=True)
TODAY = '2026-12-10'
HEADERS = {'User-Agent': 'TravelMapLocalCatalog/0.1 (local prototype; source and attribution retained)'}


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def fetch(url):
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=30) as response:
                return response.read()
        except urllib.error.HTTPError as exc:
            if attempt == 2: raise
            retry_after = exc.headers.get('Retry-After', '')
            time.sleep(int(retry_after) if retry_after.isdigit() else 30 if exc.code == 429 else 2)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(1 + attempt)


def api(host, **params):
    return json.loads(fetch(f'https://{host}/w/api.php?' + urllib.parse.urlencode({'format': 'json', **params})))


def entity(qid):
    path = ROOT / 'data/imports' / f'{qid}.json'
    if not path.exists():
        path.write_bytes(fetch(f'https://www.wikidata.org/wiki/Special:EntityData/{qid}.json'))
    return read(path)['entities'][qid]


def claims(e, prop):
    return sorted([c for c in e.get('claims', {}).get(prop, []) if c.get('rank') != 'deprecated' and 'datavalue' in c.get('mainsnak', {})], key=lambda c: c['rank'] != 'preferred')


def entities():
    rows = read(ROOT / 'data/poi/catalog-additions.json')
    titles = '|'.join(r['wikipedia'].replace('_', ' ') for r in rows)
    result = api('en.wikipedia.org', action='query', titles=titles, prop='pageprops', redirects=1)
    write(RAW / 'wikipedia-pageprops.json', result)
    aliases = {x['from']: x['to'] for key in ['normalized', 'redirects'] for x in result['query'].get(key, [])}
    pages = {p['title']: p for p in result['query']['pages'].values()}
    def work(row):
        title = row['wikipedia'].replace('_', ' ')
        while title in aliases: title = aliases[title]
        qid = row.get('sourceId') or pages[title].get('pageprops', {}).get('wikibase_item')
        if not qid: raise ValueError(f'No Wikidata entity: {title}')
        e = entity(qid)
        points = [c['mainsnak']['datavalue']['value'] for c in claims(e, 'P625') if c['mainsnak']['datavalue']['value'].get('globe') == 'http://www.wikidata.org/entity/Q2']
        if not points: raise ValueError(f'No Earth coordinate: {title} {qid}')
        point = points[0]
        if not (85 < point['longitude'] < 110 and 20 < point['latitude'] < 35): raise ValueError(f'Unexpected region: {qid}')
        p = {k: row[k] for k in ['id', 'name', 'category', 'address', 'description']}
        p.update(coordinate={'longitude': point['longitude'], 'latitude': point['latitude'], 'coordinateSystem': 'WGS84'}, source='Wikidata', sourceId=qid,
                 sourceUrl=f'https://www.wikidata.org/wiki/{qid}', sourceRevision=e['lastrevid'], updatedAt=e['modified'], fetchedAt=TODAY, coordinateRole='representative', license='CC0', image=None)
        label = e.get('labels', {}).get('en', {}).get('value')
        print(f"{row['id']}: {qid} / {label} / {point['longitude']}, {point['latitude']}", flush=True)
        return p
    records, errors = [], []
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [(r, pool.submit(work, r)) for r in rows]
        for row, job in jobs:
            try: records.append(job.result())
            except Exception as exc: errors.append({'id': row['id'], 'error': str(exc)}); print(row['id'], str(exc), flush=True)
    write(RAW / 'new-places.json', records); write(RAW / 'entity-errors.json', errors)


def clean(value):
    return re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', ' ', value))).strip()


def photos():
    places = list({p['id']: p for p in read(ROOT / 'data/poi/places.json') + read(RAW / 'new-places.json')}.values())
    overrides_path = ROOT / 'data/poi/photo-selections.json'
    overrides = read(overrides_path) if overrides_path.exists() else {}
    existing = read(ROOT / 'data/poi/images.json')
    if (RAW / 'new-images.json').exists(): existing.update(read(RAW / 'new-images.json'))
    approved, errors = {}, []
    for p in places:
        if p['id'] == 'meili': continue
        try:
            e = entity(p['sourceId'])
            candidates = overrides.get(p['id']) or [c['mainsnak']['datavalue']['value'] for c in claims(e, 'P18')]
            if isinstance(candidates, str): candidates = [candidates]
            title = next((f for f in candidates if re.search(r'\.(jpg|jpeg|png|webp)$', f, re.I)), None)
            if not title: raise ValueError('No raster photo candidate')
            metadata_path = RAW / f"photo-{p['id']}.json"
            result = read(metadata_path) if metadata_path.exists() and read(metadata_path).get('_selected') == title else api('commons.wikimedia.org', action='query', titles='File:' + title, prop='imageinfo', iiprop='url|extmetadata|size|sha1|mime', iiurlwidth=960, redirects=1)
            result['_selected'] = title; write(metadata_path, result)
            page = next(iter(result['query']['pages'].values()))
            info = page.get('imageinfo', [None])[0]
            if not info or info.get('mime') not in ['image/jpeg', 'image/png', 'image/webp']: raise ValueError('No reusable raster image')
            meta = {k: v['value'] for k, v in info['extmetadata'].items()}
            license_name = clean(meta.get('LicenseShortName', ''))
            license_url = meta.get('LicenseUrl', '')
            if not re.fullmatch(r'CC BY(?:-SA)? (?:1\.0|2\.0|2\.5|3\.0|4\.0)|CC BY-SA 3\.0 de|CC0|Public domain', license_name): raise ValueError(f'Unreviewed license: {license_name}')
            if not license_url and license_name == 'Public domain': license_url = 'https://commons.wikimedia.org/wiki/Commons:Public_domain'
            if not license_url: raise ValueError('Missing license URL')
            if license_url.startswith('//'): license_url = 'https:' + license_url
            author = clean(meta.get('Artist', ''))
            if not author: raise ValueError('Missing attribution')
            download = info.get('thumburl', info['url'])
            ext = '.png' if info['mime'] == 'image/png' else '.webp' if info['mime'] == 'image/webp' else '.jpg'
            target = ROOT / 'apps/web/public/images' / (p['id'] + ext)
            old = existing.get(p['id'], {})
            if not target.exists() or old.get('commonsTitle') != page['title']:
                time.sleep(3)
                target.write_bytes(fetch(download))
            if target.stat().st_size < 1000 or target.stat().st_size > 5000000: raise ValueError('Unexpected asset size')
            approved[p['id']] = {'url': '/images/' + target.name, 'originalUrl': info['url'], 'downloadUrl': download, 'commonsTitle': page['title'],
                'author': author, 'license': license_name, 'licenseUrl': license_url, 'sourceUrl': info.get('descriptionurl', 'https://commons.wikimedia.org/wiki/' + urllib.parse.quote(page['title'].replace(' ', '_'))),
                'verifiedAt': TODAY, 'sourceSha1': info.get('sha1'), 'sha256': hashlib.sha256(target.read_bytes()).hexdigest(),
                'width': info.get('thumbwidth', info.get('width')), 'height': info.get('thumbheight', info.get('height')),
                'description': clean(meta.get('ImageDescription', '')), 'changes': 'Wikimedia thumbnail downloaded without further changes; cropped for display with CSS object-fit.'}
            print(f"{p['id']}: {license_name} / {author[:90]} / {target.stat().st_size} bytes", flush=True)
        except Exception as exc:
            errors.append({'id': p['id'], 'error': str(exc)}); print(f"{p['id']}: ERROR {exc}", flush=True)
    write(RAW / 'new-images.json', approved); write(RAW / 'photo-errors.json', errors)


if __name__ == '__main__':
    {'entities': entities, 'photos': photos}[sys.argv[1]]()
