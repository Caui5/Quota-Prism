// Documentation images use synthetic state only. No CLI or account is queried.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),out=path.join(root,'docs/images');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const executablePath=process.env.QUOTA_BROWSER_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':undefined);
 const browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});
 try{
  const page=await browser.newPage({viewport:{width:1060,height:800},deviceScaleFactor:1.5});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
   const now=Date.now();
   const group=(id,name,short,week)=>({id,name,windows:[{id:'primary',name:'5 小时额度',durationMinutes:300,remaining:short,resetsAt:new Date(now+2*3600000).toISOString()},{id:'secondary',name:'周额度',durationMinutes:10080,remaining:week,resetsAt:new Date(now+3*86400000).toISOString()}]});
   const state=window.__docsState={settings:{pollSeconds:60,graceSeconds:30,visibleProviders:['codex','antigravity']},providers:{codex:{status:'connected',updatedAt:new Date(now).toISOString(),groups:[group('codex-demo','Codex',78,64)]},antigravity:{status:'connected',updatedAt:new Date(now).toISOString(),groups:[group('gemini-demo','Gemini Models',92,83),group('claude-demo','Claude and GPT models',87,71)]}},jobs:[],logs:[],polling:false};
   const ok=data=>Promise.resolve({ok:true,data});
   window.quota={platform:'win32',state:()=>ok(state),refresh:()=>ok(state),onState:()=>()=>{},threads:()=>ok([]),settings:input=>ok(input),folder:()=>ok(null),close(){},minimize(){},openProvider:()=>ok(null)};
  });
  await page.goto(pathToFileURL(path.join(root,'src/ui/index.html')).href);
  await page.waitForSelector('.gauge-provider');
  await page.screenshot({path:path.join(out,'windows-overview.png'),omitBackground:true});
  await page.locator('#nav-limits').click();
  await page.screenshot({path:path.join(out,'windows-limits.png'),omitBackground:true});
  await page.evaluate(()=>{
   const now=Date.now();window.__docsState.providers.codex.groups[0].windows[0].remaining=0;
   window.__docsState.jobs=[{id:'demo-job',provider:'codex',threadId:'demo-thread-not-a-real-conversation',groupId:'codex-demo',title:'示例项目 · 文档整理',message:'继续，按之前的上下文完成文档整理和校对。',enabled:true,status:'waiting',detail:'短时额度已用完，等待重置',repeat:true,minRemaining:1,resumeAfter:new Date(now+3600000).toISOString()}];
  });
  await page.locator('#nav-jobs').click();
  await page.screenshot({path:path.join(out,'windows-jobs.png'),omitBackground:true});
  if(errors.length)throw Error(errors.join('\n'));
  console.log('Created 3 documentation screenshots from synthetic state only');
 }finally{await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
