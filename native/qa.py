#!/usr/bin/env python3
"""Exercise the actual native host with isolated state and bundled Node."""
from pathlib import Path
import json,os,subprocess,tempfile,plistlib,shutil
root=Path(__file__).resolve().parents[1]
app=Path(os.environ.get('QUOTA_GLASS_TEST_APP',str(root/'dist/Quota Prism.app')))
with tempfile.TemporaryDirectory(prefix='quota-native-qa-') as data:
 # Keep automated launches out of the production app's menu bar grouping.
 original=app
 app=Path(data)/'Quota Prism QA.app'
 shutil.copytree(original,app,symlinks=True)
 info_file=app/'Contents/Info.plist'
 info=plistlib.loads(info_file.read_bytes());info['CFBundleIdentifier']='local.quotaprism.qa'
 info_file.write_bytes(plistlib.dumps(info))
 subprocess.run(['codesign','--force','--deep','--sign','-','--timestamp=none',str(app)],check=True)
 env=dict(os.environ,QUOTA_GLASS_DATA=data,QUOTA_GLASS_SCREENSHOT=str(root/'artifacts/mac-native-webkit.png'))
 (root/'artifacts').mkdir(exist_ok=True)
 result=subprocess.run([str(app/'Contents/MacOS/Quota Prism'),'--self-test'],env=env,timeout=100,capture_output=True,text=True)
 print(result.stdout)
 if result.returncode:
  print(result.stderr);raise SystemExit(result.returncode)
 state=json.loads((Path(data)/'state.json').read_text())
 assert state['jobs']==[], 'Test job was not removed'
 assert state['settings']['pollSeconds']==120, 'Preferences were not persisted'
 assert state['settings']['visibleProviders']==['codex','antigravity'], 'Display choice was not persisted'
 print('On-disk persistence: OK')
 subprocess.run(['codesign','--verify','--deep','--strict',str(app)],check=True)
 print('Bundle signature structure: OK (ad-hoc, not Developer ID)')
