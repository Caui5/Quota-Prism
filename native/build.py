#!/usr/bin/env python3
"""Build a standalone WebKit macOS app. No npm install or Electron required."""
from pathlib import Path
import hashlib,json,os,plistlib,re,shutil,subprocess,urllib.request
ROOT=Path(__file__).resolve().parents[1]
TOOLS=ROOT/'.native-tools';DIST=ROOT/'dist';APP=DIST/'Quota Prism.app';CONTENTS=APP/'Contents';RES=CONTENTS/'Resources'
NODE_VERSION='24.23.0'
NODE_ARCHIVE=f'node-v{NODE_VERSION}-darwin-arm64.tar.gz'
NODE_SHA256='fceeebf57c1f4f18aa6aa92114e60e3a55fa8a31210fffac52a2886b24a957c6'
TOOLS.mkdir(exist_ok=True);DIST.mkdir(exist_ok=True)
subprocess.run(['python3',str(ROOT/'native/icon.py')],check=True)
reuse=os.environ.get('QUOTA_PRISM_BUILD_RUNTIME')
if reuse:
 runtime=Path(reuse)
 actual=subprocess.check_output([str(runtime/'node'),'-p',"process.version+'/'+process.arch"],text=True).strip()
 if actual!=f'v{NODE_VERSION}/arm64' or not (runtime/'NODE-LICENSE').is_file():raise SystemExit('Invalid reusable runtime')
 node_binary=runtime/'node';node_license=runtime/'NODE-LICENSE'
else:
 archive=TOOLS/NODE_ARCHIVE
 if not archive.exists():
  print('Downloading official Node.js runtime…',flush=True)
  urllib.request.urlretrieve(f'https://nodejs.org/dist/v{NODE_VERSION}/{NODE_ARCHIVE}',archive)
 if hashlib.sha256(archive.read_bytes()).hexdigest()!=NODE_SHA256:raise SystemExit('Node.js checksum mismatch')
 node_dir=TOOLS/f'node-v{NODE_VERSION}-darwin-arm64'
 if not node_dir.exists():
  subprocess.run(['tar','-xzf',str(archive),'-C',str(TOOLS)],check=True)
 node_binary=node_dir/'bin/node';node_license=node_dir/'LICENSE'
if APP.exists():shutil.rmtree(APP)
(CONTENTS/'MacOS').mkdir(parents=True);(RES/'runtime').mkdir(parents=True);(RES/'native').mkdir();(RES/'src/ui').mkdir(parents=True)
shutil.copy2(node_binary,RES/'runtime/node');shutil.copy2(node_license,RES/'runtime/NODE-LICENSE')
for name in ['backend.cjs','bridge.js']:shutil.copy2(ROOT/'native'/name,RES/'native'/name)
for name in ['codex.cjs','antigravity.cjs','engine.cjs','preferences.cjs','tray-menu.cjs']:shutil.copy2(ROOT/'src'/name,RES/'src'/name)
for name in ['dashboard.js','quota-sheet.js','app.js']:shutil.copy2(ROOT/'src/ui'/name,RES/'src/ui'/name)
# Flatten only the active stylesheet chain. Legacy themes and assets are not shipped.
def flatten(file,seen=None):
 seen=set() if seen is None else seen
 file=file.resolve()
 if file in seen:return ''
 seen.add(file)
 css=file.read_text()
 return re.sub(r"@import\s+url\(['\"]?(.*?)['\"]?\);",lambda m:flatten(file.parent/m[1],seen),css)
css=flatten(ROOT/'src/ui/liquid.css');css=re.sub(r'/\*.*?\*/','',css,flags=re.S)
(RES/'src/ui/liquid.css').write_text(css)
shutil.copy2(ROOT/'src/ui/index.html',RES/'src/ui/index.html')
shutil.copy2(ROOT/'src/ui/prism.svg',RES/'src/ui/prism.svg')
shutil.copy2(ROOT/'assets/icon.icns',RES/'icon.icns')
version=json.loads((ROOT/'package.json').read_text())['version']
info={'CFBundleName':'Quota Prism','CFBundleDisplayName':'Quota Prism','CFBundleIdentifier':'local.quotaprism.desktop','CFBundleExecutable':'Quota Prism','CFBundlePackageType':'APPL','CFBundleShortVersionString':version,'CFBundleVersion':version,'CFBundleIconFile':'icon.icns','LSMinimumSystemVersion':'13.5','LSApplicationCategoryType':'public.app-category.productivity','NSHighResolutionCapable':True,'NSPrincipalClass':'NSApplication','NSHumanReadableCopyright':'Quota Prism · Node.js third-party license included'}
(CONTENTS/'Info.plist').write_bytes(plistlib.dumps(info))
subprocess.run(['xcrun','swiftc','-swift-version','5','-O','-whole-module-optimization','-target','arm64-apple-macosx13.5','-framework','AppKit','-framework','WebKit','-framework','ServiceManagement','-framework','IOKit',str(ROOT/'native/QuotaPrism.swift'),str(ROOT/'native/StatusPanel.swift'),str(ROOT/'native/main.swift'),'-o',str(CONTENTS/'MacOS/Quota Prism')],check=True)
# No native addon modules are shipped. Remove non-exported local symbols from
# the bundled runtime; keep exported symbols and all runtime data.
subprocess.run(['strip','-x',str(RES/'runtime/node')],check=True)
# Ad-hoc signatures make the modified bundle structurally valid; no Developer ID/notarization.
subprocess.run(['codesign','--force','--sign','-','--timestamp=none',str(RES/'runtime/node')],check=True)
subprocess.run(['codesign','--force','--deep','--sign','-','--timestamp=none',str(APP)],check=True)
if '--app-only' not in os.sys.argv:
 stage=TOOLS/'dmg-stage'
 if stage.exists():shutil.rmtree(stage)
 stage.mkdir();shutil.copytree(APP,stage/'Quota Prism.app',symlinks=True);(stage/'Applications').symlink_to('/Applications')
 dmg=DIST/f'Quota-Prism-{version}-mac-arm64.dmg'
 if dmg.exists():dmg.unlink()
 subprocess.run(['hdiutil','create','-volname','Quota Prism','-srcfolder',str(stage),'-format','ULMO','-o',str(dmg)],check=True)
 shutil.rmtree(stage)
 print(f'Created {dmg} ({dmg.stat().st_size/1024/1024:.1f} MiB)')
print(f'Standalone app: {APP}')
