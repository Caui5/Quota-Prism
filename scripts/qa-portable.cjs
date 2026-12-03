// NSIS portable launchers are not Electron inspector processes. Launch the
// actual single-file artifact, then connect to its renderer over loopback CDP.
const {chromium}=require('playwright');
const {spawn,execFile}=require('node:child_process');
const net=require('node:net'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'artifacts/windows');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port;await new Promise(resolve=>server.close(resolve));
 const env={...process.env,QUOTA_GLASS_DATA:fs.mkdtempSync(path.join(out,'qa-portable-'))};delete env.ELECTRON_RUN_AS_NODE;
 const executable=process.env.QUOTA_PORTABLE_EXE||path.join(root,`dist/Quota-Prism-${require('../package.json').version}-windows-x64.exe`);
 const child=spawn(executable,[`--remote-debugging-port=${port}`,'--hidden'],{env,windowsHide:true,stdio:'ignore'});
 let browser;let exited=false;child.once('exit',()=>exited=true);child.on('error',()=>{});
 try{
  const deadline=Date.now()+90000;
  while(Date.now()<deadline){
   try{browser=await chromium.connectOverCDP(`http://127.0.0.1:${port}`,{timeout:1000});break;}catch{}
   if(exited)throw Error('Portable launcher exited before opening its renderer');
   await new Promise(resolve=>setTimeout(resolve,300));
  }
  assert.ok(browser,'Portable renderer did not start');
  const context=browser.contexts()[0];let page=context.pages()[0];
  if(!page)page=await context.waitForEvent('page');
  await page.waitForSelector('.gauge-provider');
  let state;
  while(Date.now()<deadline){
   state=(await page.evaluate(()=>window.quota.state())).data;
   if(state.providers.codex&&state.providers.antigravity&&!state.polling)break;
   await new Promise(resolve=>setTimeout(resolve,250));
  }
  assert.equal(state.jobs.length,0);
  for(const id of ['codex','antigravity'])assert.equal(state.providers[id]?.status,'connected',`${id}: ${state.providers[id]?.error}`);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()),'#87ceeb');
  await page.screenshot({path:path.join(out,'portable-overview.png')});
  const result={singleFileLaunch:true,skyPalette:true,providers:['codex','antigravity'],bothConnected:true,jobs:0};
  fs.writeFileSync(path.join(out,'portable-result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
 }finally{
  if(browser){try{const session=await browser.newBrowserCDPSession();await session.send('Browser.close');}catch{}try{await browser.close();}catch{}}
  for(let i=0;i<20&&!exited;i++)await new Promise(resolve=>setTimeout(resolve,250));
  if(!exited&&child.pid)await new Promise(resolve=>execFile('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true},resolve));
 }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
