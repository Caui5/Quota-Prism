// Native host protocol: newline-delimited JSON on anonymous pipes, no HTTP port.
const fs=require('node:fs');
const path=require('node:path');
const readline=require('node:readline');
const {CodexClient,normalizeCodex}=require('../src/codex.cjs');
const {AntigravityClient}=require('../src/antigravity.cjs');
const {Store,Engine}=require('../src/engine.cjs');
const {validateProviderSelection}=require('../src/preferences.cjs');
const {buildTrayMenu}=require('../src/tray-menu.cjs');
const codex=new CodexClient(),antigravity=new AntigravityClient();
const store=new Store(path.join(process.env.QUOTA_GLASS_DATA,'state.json'));
let timer,closing=false;
const emit=message=>{if(!closing)process.stdout.write(JSON.stringify(message)+'\n');};
const state=()=>engine.state;
const broadcast=()=>emit({event:'state',data:state(),menu:buildTrayMenu(engine.state,{open(){},refresh(){},quit(){}}).map(({label,type,enabled})=>({label,type,enabled}))});
const engine=new Engine(store,{codex:{usage:async()=>normalizeCodex(await codex.usage()),threads:()=>codex.threads(),resume:(...args)=>codex.resume(...args),request:(...args)=>codex.request(...args)},antigravity},broadcast);
codex.on('notification',msg=>{
 if(msg.method!=='turn/completed')return;
 const job=store.data.jobs.find(j=>j.provider==='codex'&&j.threadId===msg.params?.threadId&&['running','dispatching'].includes(j.status));
 if(job){const status=msg.params?.turn?.status,message=msg.params?.turn?.error?.message||`Codex 执行状态：${status}`;engine.finish(job.id,{type:status==='completed'?'completed':'error',message,quotaBlocked:/usage.limit|rate.limit|quota.exceed|额度|配额/i.test(message)});}
});
codex.on('approval',msg=>{const job=store.data.jobs.find(j=>j.threadId===msg.params?.threadId&&j.provider==='codex');if(job)engine.finish(job.id,{type:'error',message:'会话需要交互确认，请在 Codex 中处理后再启用'});});
async function refresh(){await engine.refresh();return state();}
function schedule(){clearTimeout(timer);if(!closing)timer=setTimeout(async()=>{try{await refresh();}finally{schedule();}},store.data.settings.pollSeconds*1000);}
const methods={
 state,
 refresh,
 async threads(provider){
  if(provider==='antigravity')return antigravity.threads();
  if(provider!=='codex')throw Error('未知服务');
  const result=await codex.threads();return (result.data||[]).filter(t=>!t.ephemeral).map(t=>({id:t.id,name:t.name||t.preview?.slice(0,100)||t.id,cwd:t.cwd||'',status:t.status?.type||'unknown'}));
 },
 'job:add':input=>engine.addJob(input),
 'job:toggle':(id,on)=>engine.toggle(id,on),
 'job:remove':id=>engine.remove(id),
 settings(input){
  const s=store.data.settings;
  if(input.visibleProviders!=null)s.visibleProviders=validateProviderSelection(input.visibleProviders);
  if(input.pollSeconds!=null)s.pollSeconds=Math.max(30,Math.min(600,Number(input.pollSeconds)||60));
  if(input.graceSeconds!=null)s.graceSeconds=Math.max(0,Math.min(300,Number(input.graceSeconds)||0));
  if(input.keepAwake!=null)s.keepAwake=!!input.keepAwake;
  if(input.launchAtLogin!=null)s.launchAtLogin=!!input.launchAtLogin;
  store.save();schedule();broadcast();
  if(input.visibleProviders!=null)refresh().catch(e=>emit({event:'error',message:e.message}));
  return s;
 }
};
readline.createInterface({input:process.stdin}).on('line',async line=>{
 let req;try{req=JSON.parse(line);if(!Object.hasOwn(methods,req.method))throw Error('未知操作');const data=await methods[req.method](...(req.args||[]));emit({id:req.id,result:{ok:true,data:data??null}});}catch(e){emit({id:req?.id,result:{ok:false,error:e.message}});}
}).on('close',shutdown);
function shutdown(){if(closing)return;closing=true;engine.stopped=true;clearTimeout(timer);store.save();codex.close();antigravity.close();setTimeout(()=>process.exit(0),100).unref();}
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
broadcast();schedule();refresh().catch(e=>emit({event:'error',message:e.message}));
