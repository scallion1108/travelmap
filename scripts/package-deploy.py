"""Create an uploadable source archive without local configuration or user data."""
import hashlib
import json
import os
from pathlib import Path
import zipfile

root = Path(__file__).resolve().parent.parent
output = root / 'release'
output.mkdir(exist_ok=True)
roots = ['apps', 'packages', 'data', 'scripts', 'tests', 'docs', 'extensions/flight-reader']
excluded = {'node_modules', 'dist', '.git', '__pycache__', 'test-results', 'playwright-report', 'release'}
extensions = {'.ts', '.tsx', '.css', '.html', '.json', '.geojson', '.jpg', '.jpeg', '.png', '.webp', '.svg', '.ico', '.woff2', '.mjs', '.py', '.ps1', '.md', '.yaml', '.yml'}
files = [root / name for name in ['package.json', 'package-lock.json', 'render.yaml', '.gitignore', '.env.example', 'README.md', 'playwright.config.ts', 'vitest.config.ts']]
for name in roots:
    for directory, children, names in os.walk(root / name, followlinks=False):
        children[:] = [child for child in children if child not in excluded and not child.startswith('.')]
        for name in names:
            path = Path(directory) / name
            if name.startswith('.') or (path.suffix.lower() not in extensions and not (root / 'extensions/flight-reader' == path.parent and path.suffix == '.js')): continue
            if path.relative_to(root).parts[0] == 'docs' and path.suffix != '.md': continue
            if path.is_symlink() or not path.resolve().is_relative_to(root): raise ValueError('Source outside workspace')
            files.append(path)

# Compare locally without displaying credentials or putting them in the archive.
secrets = [os.environ.get('AMAP_WEB_SERVICE_KEY', '')]
env = root / '.env'
if env.exists():
    for line in env.read_text(encoding='utf-8-sig').splitlines():
        key, _, value = line.partition('=')
        if key.strip() == 'AMAP_WEB_SERVICE_KEY': secrets.append(value.strip().strip('\"\''))
secrets = [secret.encode() for secret in secrets if len(secret) >= 12]
files = sorted(set(files))
for path in files:
    content = path.read_bytes()
    if any(secret in content for secret in secrets): raise ValueError('Credential detected in deployment source; archive was not created')

archive = output / 'travelmap-deploy.zip'
temporary = output / 'travelmap-deploy.tmp.zip'
with zipfile.ZipFile(temporary, 'w', compression=zipfile.ZIP_DEFLATED) as bundle:
    for path in files: bundle.write(path, path.relative_to(root).as_posix())
temporary.replace(archive)
manifest = {'archive': archive.name, 'sha256': hashlib.sha256(archive.read_bytes()).hexdigest(), 'files': [p.relative_to(root).as_posix() for p in files]}
(output / 'travelmap-deploy-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps({'files': len(files), 'bytes': archive.stat().st_size, 'credentialScan': 'passed', 'archive': str(archive)}))
