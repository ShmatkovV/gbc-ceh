"""Build the desktop assets from Android sources without copying finance logic into a fork."""
from pathlib import Path
import shutil, hashlib, json, re
root=Path(__file__).resolve().parent
src=root.parent/'app/src/main/assets'
web=root/'web'
if web.exists(): shutil.rmtree(web)
web.mkdir()
for name in ['core.js','app.js','app.css','fonts']:
 p=src/name
 if p.is_dir(): shutil.copytree(p,web/name)
 else: shutil.copyfile(p,web/name)
for name in ['index.html','desktop.js','desktop.css','manifest.webmanifest','icon-192.png','icon-512.png']:
 shutil.copyfile(root/name,web/name)
digest=hashlib.sha256()
files=['/']+['/'+str(p.relative_to(web)).replace('\\','/') for p in sorted(web.rglob('*')) if p.is_file()]
for location in files[1:]:
 digest.update(location.encode());digest.update((web/location[1:]).read_bytes())
version=digest.hexdigest()[:16]
template=(root/'sw.template.js').read_text()
(web/'sw.js').write_text(template.replace('__CACHE_VERSION__',version).replace('__ASSETS__',json.dumps(files,ensure_ascii=False)),encoding='utf-8')
version_name=re.search(r"versionName\s+'([^']+)'",(root.parent/'app/build.gradle').read_text()).group(1)
print(f'Desktop assets: {version_name}, {len(files)} offline paths, {version}')
assert (web/'core.js').read_bytes()==(src/'core.js').read_bytes()
assert (web/'app.js').read_bytes()==(src/'app.js').read_bytes()
