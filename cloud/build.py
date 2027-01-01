"""Build static hosted cloud app from the single shared UI; configuration supplied separately."""
from pathlib import Path
import shutil, json, os, hashlib
root=Path(__file__).resolve().parent
src=root.parent/'app/src/main/assets';desktop=root.parent/'desktop';out=root/'public'
if out.exists(): shutil.rmtree(out)
out.mkdir()
for n in ['core.js','app.js','app.css','fonts']:
 p=src/n
 if p.is_dir():shutil.copytree(p,out/n)
 else:shutil.copy2(p,out/n)
for n in ['desktop.css','icon-192.png','icon-512.png','manifest.webmanifest']:
 shutil.copy2(desktop/n,out/n)
for n in ['index.html','cloud-bridge.js','viewer.html','viewer-bridge.js','viewer.js','viewer.css']:
 shutil.copy2(root/n,out/n)
config_file=Path(os.environ['GBC_WEB_CONFIG'])
cfg=json.loads(config_file.read_text());assert cfg['projectId']=='gbc-e60c0' and cfg['authDomain']=='gbc-e60c0.firebaseapp.com'
(out/'firebase-config.js').write_text('window.GBCFirebaseConfig='+json.dumps(cfg,separators=(',',':'))+';\n')
assets=['/']+['/'+str(p.relative_to(out)).replace('\\','/') for p in sorted(out.rglob('*')) if p.is_file()]
hashv=hashlib.sha256(b''.join((out / a[1:]).read_bytes() for a in assets[1:])).hexdigest()[:16]
(out/'sw.js').write_text((root/'sw.template.js').read_text().replace('__CACHE_VERSION__',hashv).replace('__ASSETS__',json.dumps(assets)))
print('Built cloud web application from shared core:',len(list(out.rglob('*'))),'files')
