#!/usr/bin/env python3
"""Render documentation screenshots with the local Mac app and synthetic data only.
No account, CLI, user state, login-item or production bundle identity is used.
Requires macOS, Xcode Command Line Tools and an installed Mac build.
"""
from pathlib import Path
import argparse,json,os,plistlib,shutil,subprocess,tempfile
ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser()
parser.add_argument('--app',type=Path,default=Path('/Applications/Quota Prism.app'))
parser.add_argument('--output',type=Path,default=ROOT/'docs/images')
args=parser.parse_args()
OUT=args.output.resolve()
OUT.mkdir(parents=True,exist_ok=True)
SCREENSHOTS=('overview','limits','jobs','settings','codex-only','new-task','menubar-panel')
FIXED=1796212800000  # 2026-12-02 20:00, Asia/Shanghai
BACKEND=r'''
const readline=require('node:readline');
const now=1796212800000;
const group=(id,name,short,week)=>({id,name,windows:[{id:'primary',name:'5 小时额度',durationMinutes:300,remaining:short,resetsAt:new Date(now+7200000).toISOString()},{id:'secondary',name:'周额度',durationMinutes:10080,remaining:week,resetsAt:new Date(now+3*86400000).toISOString()}]});
const state={settings:{pollSeconds:60,graceSeconds:30,visibleProviders:['codex','antigravity'],launchAtLogin:false,keepAwake:false},providers:{codex:{status:'connected',updatedAt:new Date(now).toISOString(),groups:[{...group('codex-demo','Codex',78,64),plan:'pro'}]},antigravity:{status:'connected',updatedAt:new Date(now).toISOString(),groups:[group('gemini-demo','Gemini Models',92,83),group('claude-demo','Claude and GPT models',87,71)]}},jobs:[{id:'demo-waiting',provider:'codex',threadId:'demo-thread-docs',groupId:'codex-demo',title:'示例项目 · 文档整理',message:'继续，按之前的上下文完成文档整理和校对。',enabled:true,status:'waiting',detail:'已观察到额度耗尽，等待恢复与缓冲复查',repeat:true,minRemaining:5,resumeAfter:now+45*60000}],logs:[],polling:false};
const send=x=>process.stdout.write(JSON.stringify(x)+'\n');
const broadcast=()=>send({event:'state',data:state,menu:[]});
readline.createInterface({input:process.stdin}).on('line',line=>{
 const req=JSON.parse(line);let data=null;
 switch(req.method){
 case 'state':case 'refresh':data=state;break;
 case 'settings':Object.assign(state.settings,req.args[0]);data=state.settings;broadcast();break;
 case 'threads':data=[{id:'demo-thread-docs',name:'示例项目 · 文档整理',cwd:'',status:'idle'},{id:'demo-thread-website',name:'示例项目 · 网站优化',cwd:'',status:'idle'}];break;
 default:send({id:req.id,result:{ok:false,error:'Documentation capture never starts real tasks'}});return;
 }
 send({id:req.id,result:{ok:true,data}});
}).on('close',()=>process.exit(0));broadcast();
'''
CAPTURE=r'''
    func runSelfTest() {
        window.setContentSize(NSSize(width:680,height:560))
        guard let version=Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String else {
            fatalErrorDialog("Bundle version missing");return
        }
        let check="""
        const initial=await quota.state();
        if(!initial.ok)throw Error('Fixture state unavailable');
        window.__quotaReceive({event:'state',data:initial.data});
        for(const view of ['overview','limits','jobs','logs','settings']){
          document.querySelector('#nav-'+view).click();
          await new Promise(resolve=>setTimeout(resolve,50));
          const content=document.querySelector('#content');
          if(!content.textContent.trim())throw Error('Empty view: '+view);
          if(document.documentElement.scrollWidth>innerWidth+1||content.scrollWidth>content.clientWidth+1)
            throw Error('Horizontal overflow: '+view+' at '+innerWidth+'x'+innerHeight);
        }
        const versionText='版本 '+version+' · 原生 WebKit';
        if(!document.querySelector('#content').textContent.includes(versionText))
          throw Error('Settings does not display the bundle version '+version);
        return innerWidth+'x'+innerHeight+': compact layout and bundle version passed';
        """
        web.callAsyncJavaScript(check,arguments:["version":version],in:nil,in:.page){result in
            switch result {
            case .failure(let error):self.fatalErrorDialog("Screenshot preflight: \(error)")
            case .success(let value):print("WKWebView:",value);self.captureDocs(0)
            }
        }
    }
    func saveDocs(_ image:NSImage,_ name:String) {
        let scale:CGFloat=image.size.width>800 ? 0.625 : 1
        let size=NSSize(width:image.size.width*scale,height:image.size.height*scale)
        let composed=NSImage(size:size);composed.lockFocus()
        NSColor(srgbRed:0.075,green:0.075,blue:0.085,alpha:1).setFill();NSRect(origin:.zero,size:size).fill()
        image.draw(in:NSRect(origin:.zero,size:size));composed.unlockFocus()
        guard let data=composed.tiffRepresentation,let bitmap=NSBitmapImageRep(data:data),let png=bitmap.representation(using:.png,properties:[:]),let folder=ProcessInfo.processInfo.environment["QUOTA_DOCS_OUT"] else {fatalErrorDialog("PNG export failed");return}
        do {try png.write(to:URL(fileURLWithPath:folder).appendingPathComponent(name));print("Captured",name)} catch {fatalErrorDialog(error.localizedDescription)}
    }
    func captureDocs(_ index:Int) {
        let steps:[(String,String)]=[
            ("macos-overview.png","document.querySelector('[data-view=overview]').click();const picker=document.querySelector('[data-group=antigravity]');if(picker){picker.value='gemini-demo';picker.dispatchEvent(new Event('change',{bubbles:true}))}"),
            ("macos-limits.png","document.querySelector('[data-view=limits]').click();"),
            ("macos-jobs.png","document.querySelector('[data-view=jobs]').click();"),
            ("macos-settings.png","await quota.settings({visibleProviders:['codex']});document.querySelector('[data-view=settings]').click();"),
            ("macos-codex-only.png","await quota.settings({visibleProviders:['codex']});document.querySelector('[data-view=overview]').click();"),
            ("macos-new-task.png","await quota.settings({visibleProviders:['codex','antigravity']});document.querySelector('[data-view=jobs]').click();document.querySelector('[data-add]').click();await new Promise(r=>setTimeout(r,100));const choices=document.querySelector('#job-thread');choices.value='demo-thread-docs';")
        ]
        guard index<steps.count else {
            let panel=QuotaStatusPanel(state:latestState,owner:self);let root=panel.view
            let host=NSWindow(contentRect:NSRect(origin:.zero,size:panel.preferredContentSize),styleMask:.borderless,backing:.buffered,defer:false)
            host.contentView=root;host.layoutIfNeeded();root.layoutSubtreeIfNeeded()
            DispatchQueue.main.asyncAfter(deadline:.now()+0.2){
                host.layoutIfNeeded();root.layoutSubtreeIfNeeded()
                if let bitmap=root.bitmapImageRepForCachingDisplay(in:root.bounds){root.cacheDisplay(in:root.bounds,to:bitmap);let image=NSImage(size:root.bounds.size);image.addRepresentation(bitmap);self.saveDocs(image,"macos-menubar-panel.png")}
                NSApp.terminate(nil)
            }
            return
        }
        window.setContentSize(NSSize(width:1060,height:index==3 ? 1060 : 900))
        let js="const initial=await quota.state();window.__quotaReceive({event:'state',data:initial.data});if(!document.querySelector('#docs-no-motion')){const style=document.createElement('style');style.id='docs-no-motion';style.textContent='*,*::before,*::after{animation:none!important;transition:none!important}';document.head.append(style)}await new Promise(r=>setTimeout(r,100));"+steps[index].1+"await new Promise(r=>setTimeout(r,300));document.querySelector('#content').scrollTop=0;document.activeElement?.blur();document.body.offsetHeight;return document.querySelector('#content').textContent.length;"
        web.callAsyncJavaScript(js,arguments:[:],in:nil,in:.page){result in
            switch result {
            case .failure(let error):self.fatalErrorDialog("Screenshot navigation: \(error)")
            case .success:
                let configuration=WKSnapshotConfiguration();configuration.afterScreenUpdates=true
                self.web.takeSnapshot(with:configuration){image,error in
                    guard let image else {self.fatalErrorDialog("Snapshot: \(String(describing:error))");return}
                    self.saveDocs(image,steps[index].0);self.captureDocs(index+1)
                }
            }
        }
    }
'''
with tempfile.TemporaryDirectory(prefix='quota-macos-docs-') as temp:
 temp=Path(temp);app=temp/'Quota Prism Documentation.app'
 shutil.copytree(args.app,app,symlinks=True);contents=app/'Contents';resources=contents/'Resources'
 info_path=contents/'Info.plist';info=plistlib.loads(info_path.read_bytes())
 if info['CFBundleShortVersionString']!=json.loads((ROOT/'package.json').read_text())['version']:raise SystemExit('Use a local Mac app matching the repository version')
 info['CFBundleIdentifier']='local.quotaprism.documentation';info_path.write_bytes(plistlib.dumps(info))
 (resources/'native/backend.cjs').write_text(BACKEND)
 bridge=resources/'native/bridge.js'
 clock="""(()=>{const RealDate=Date;class DemoDate extends RealDate{constructor(...args){super(...(args.length?args:[__FIXED__]))}static now(){return __FIXED__}}window.Date=DemoDate;})();\n""".replace('__FIXED__',str(FIXED))
 bridge.write_text(clock+bridge.read_text())
 source=(ROOT/'native/QuotaPrism.swift').read_text();start=source.index('    func runSelfTest()');end=source.index('    func testLayouts(',start)
 source=source[:start]+CAPTURE+source[end:]
 host=temp/'QuotaPrism.swift';host.write_text(source)
 subprocess.run(['xcrun','swiftc','-swift-version','5','-O','-target','arm64-apple-macosx13.5','-framework','AppKit','-framework','WebKit','-framework','ServiceManagement','-framework','IOKit',str(host),str(ROOT/'native/StatusPanel.swift'),str(ROOT/'native/main.swift'),'-o',str(contents/'MacOS/Quota Prism')],check=True)
 subprocess.run(['codesign','--force','--deep','--sign','-','--timestamp=none',str(app)],check=True)
 screenshots=temp/'screenshots';screenshots.mkdir()
 env=dict(os.environ,QUOTA_GLASS_DATA=str(temp/'isolated-state'),QUOTA_DOCS_OUT=str(screenshots))
 subprocess.run([str(contents/'MacOS/Quota Prism'),'--self-test','--hidden'],env=env,check=True,timeout=90)
 for name in SCREENSHOTS:
  png=screenshots/f'macos-{name}.png'
  if not png.is_file() or png.stat().st_size<=24 or not png.read_bytes().startswith(b'\x89PNG\r\n\x1a\n'):
   raise SystemExit(f'Missing or invalid screenshot: {png.name}')
  shutil.copy2(png,OUT/png.name)
# Optional lossless optimization: remove the unused opaque alpha channel.
try:
 from PIL import Image
except ImportError:
 pass
else:
 for name in SCREENSHOTS:
  png=OUT/f'macos-{name}.png'
  with Image.open(png) as image:
   rgb=image.convert('RGB');profile=image.info.get('icc_profile')
  rgb.save(png,optimize=True,**({'icc_profile':profile} if profile else {}))
print('Created 7 macOS screenshots using synthetic fixtures only.')
