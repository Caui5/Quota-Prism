// Source and packaged Windows smoke test. All settings/jobs use isolated data.
const {_electron:electron}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const out=path.join(root,'artifacts/windows');fs.mkdirSync(out,{recursive:true});
const data=fs.mkdtempSync(path.join(out,'qa-data-'));
const exe=process.env.QUOTA_GLASS_EXE;
const checkScheduledRefresh=process.env.QUOTA_EXPECT_SCHEDULED_REFRESH==='1';
if(checkScheduledRefresh)fs.writeFileSync(path.join(data,'state.json'),JSON.stringify({settings:{pollSeconds:30}}));
const env={...process.env,QUOTA_GLASS_DATA:data};delete env.ELECTRON_RUN_AS_NODE;
(async()=>{
 let app;
 const errors=[];
 const launch=()=>electron.launch({...(exe?{executablePath:exe}:{}),args:exe?[]:[root],env,timeout:60000});
 try{
  app=await launch();let page=await app.firstWindow();page.on('pageerror',e=>errors.push(e.message));
  await page.waitForSelector('.gauge-provider');
  let state;const deadline=Date.now()+80000;
  while(Date.now()<deadline){
   state=(await page.evaluate(()=>window.quota.state())).data;
   if(state.providers.codex&&state.providers.antigravity&&!state.polling)break;
   await new Promise(resolve=>setTimeout(resolve,250));
  }
  assert.ok(state.providers.codex&&state.providers.antigravity&&!state.polling,'Initial quota sync did not finish');
  assert.equal(state.jobs.length,0);assert.equal(await page.evaluate(()=>window.quota.platform),'win32');
  const providers=Object.fromEntries(Object.entries(state.providers).map(([id,p])=>[id,{status:p.status,groups:p.groups?.length||0,error:p.error}]));
  if(process.env.QUOTA_EXPECT_CONNECTED==='1')for(const p of Object.values(providers))assert.equal(p.status,'connected',p.error);
  if(checkScheduledRefresh){
   const updatedAt=state.providers.antigravity.updatedAt;
   assert.equal(state.providers.antigravity.status,'connected');
   const nextRefreshDeadline=Date.now()+55000;
   let next;
   while(Date.now()<nextRefreshDeadline){
    next=(await page.evaluate(()=>window.quota.state())).data;
    if(!next.polling&&next.providers.antigravity.updatedAt!==updatedAt)break;
    await new Promise(resolve=>setTimeout(resolve,250));
   }
   assert.equal(next.providers.antigravity.status,'connected');
   assert.notEqual(next.providers.antigravity.updatedAt,updatedAt,'Antigravity quota should refresh again on schedule');
  }
  await page.screenshot({path:path.join(out,'overview.png')});
  const appearance=await app.evaluate(async({BrowserWindow})=>{
   const w=BrowserWindow.getAllWindows()[0],capture=await w.webContents.capturePage(),pixels=capture.getBitmap(),{width,height}=capture.getSize();
   const alpha=(x,y)=>pixels[(y*width+x)*4+3];
   return {background:w.getBackgroundColor(),corners:[alpha(0,0),alpha(width-1,0),alpha(0,height-1),alpha(width-1,height-1)]};
  });
  assert.ok(appearance.corners.every(alpha=>alpha===0),'Window corners must be fully transparent');
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()),'#87ceeb');
  for(const view of ['limits','jobs','logs','settings']){
   await page.locator(`#nav-${view}`).click();
   await page.screenshot({path:path.join(out,view+'.png')});
  }
  assert.ok((await page.locator('#content').innerText()).includes(require('../package.json').version+' · Windows'));
  assert.ok(!(await page.locator('#content').innerText()).includes('原生 WebKit'));
  await page.selectOption('[name="providerDisplay"]','codex');
  await page.selectOption('[name="pollSeconds"]','600');
  await page.locator('[name="solid"]').check();
  await page.getByRole('button',{name:'保存设置',exact:true}).click();
  await page.waitForSelector('.toast.visible');
  await page.locator('#nav-overview').click();
  assert.equal(await page.locator('.gauge-provider').count(),1);
  await page.locator('#nav-jobs').click();
  await page.getByRole('button',{name:'添加项目',exact:true}).click();
  await page.waitForSelector('#job-dialog[open]');
  await page.getByRole('button',{name:'取消',exact:true}).click();
  // Synthetic target only. Pause immediately; never poll or send a turn.
  const lifecycle=await page.evaluate(async()=>{
   const state=(await window.quota.state()).data;const group=state.providers.codex?.groups?.[0];
   if(!group)return {skipped:'Codex quota is unavailable'};
   const added=await window.quota.addJob({provider:'codex',groupId:group.id,threadId:'qa-nonexistent-thread-00000000',title:'Windows QA · synthetic target',message:'QA fixture',minRemaining:1,repeat:false});
   if(!added.ok)throw Error(added.error);
   const paused=await window.quota.toggleJob(added.data.id,false);if(!paused.ok)throw Error(paused.error);
   const removed=await window.quota.removeJob(added.data.id);if(!removed.ok)throw Error(removed.error);
   return {added:true,paused:true,removed:true};
  });
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(680,560));
  await page.locator('#nav-overview').click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:path.join(out,'compact.png')});
  await page.locator('#close').click();
  assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isVisible()),false);
  await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.show();w.setSize(1060,800);});
  await page.locator('#minimize').click();
  assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isMinimized()),true);
  await app.close();app=null;
  app=await launch();page=await app.firstWindow();
  await page.waitForSelector('.gauge-provider');
  const restored=(await page.evaluate(()=>window.quota.state())).data;
  assert.deepEqual(restored.settings.visibleProviders,['codex']);assert.equal(restored.settings.pollSeconds,600);
  assert.equal(restored.jobs.length,0);assert.equal(await page.evaluate(()=>document.body.classList.contains('solid')),true);
  assert.deepEqual(errors,[]);
  const result={artifact:exe||'source',providers,lifecycle,appearance,skyPalette:true,settingsPersisted:true,closeToTray:true,minimize:true,compactOverflow:false,scheduledRefreshChecked:checkScheduledRefresh,errors};
  fs.writeFileSync(path.join(out,exe?'packaged-result.json':'source-result.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
 }finally{if(app)await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
