// The Electron-only branch observes the real Tray and native Menu instances.
// It is loaded only by this isolated QA launch, never by the shipped app.
if(process.versions.electron){
  const {Tray,Menu}=require('electron');
  const capture=globalThis.__quotaTrayQA={tray:null,menu:null,popup:null};
  const on=Tray.prototype.on;
  Tray.prototype.on=function(event,listener){if(event==='right-click')capture.tray=this;return on.call(this,event,listener);};
  const build=Menu.buildFromTemplate;
  Menu.buildFromTemplate=function(template){const menu=build.call(this,template);capture.menu=menu;return menu;};
  // Capture the actual native menu passed by the real right-click handler.
  // Suppress the OS popup so unattended QA does not take desktop input focus.
  Tray.prototype.popUpContextMenu=function(menu){capture.popup=menu.items.map(i=>({label:i.label,enabled:i.enabled,type:i.type}));};
}else{
  const {_electron:electron}=require('playwright');
  const assert=require('node:assert/strict');
  const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
  (async()=>{
    const temp=fs.mkdtempSync(path.join(os.tmpdir(),'quota-prism-tray-'));
    const env={...process.env,QUOTA_GLASS_DATA:temp};delete env.ELECTRON_RUN_AS_NODE;
    // Load the source directory or the packaged ASAR in Electron's default
    // launcher, which supports the early --require observer in both cases.
    const artifact=process.env.QUOTA_GLASS_ASAR||path.resolve(__dirname,'..');
    const args=['--require',__filename,artifact];
    const app=await electron.launch({args,env});
    try{
      const page=await app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.waitForSelector('.quota-card');
      await page.waitForFunction(()=>document.querySelector('#footer-status').textContent.includes('2/2'),null,{timeout:65000});
      const before=await app.evaluate(()=>{const q=globalThis.__quotaTrayQA;q.tray.emit('right-click');return q.popup;});
      const text=before.map(row=>row.label).join('\n');
      assert.match(text,/Codex · 已连接/);assert.match(text,/Antigravity · 已连接/);
      assert.match(text,/5 小时剩余 \d/);assert.match(text,/周剩余 \d/);
      const during=await app.evaluate(()=>{
        const q=globalThis.__quotaTrayQA;
        q.menu.items.find(item=>item.label==='立即刷新额度').click();
        q.tray.emit('right-click');return q.popup;
      });
      assert.equal(during.find(row=>row.label==='正在刷新额度…').enabled,false);
      await page.waitForFunction(()=>document.querySelector('#footer-status').textContent.includes('2/2'),null,{timeout:65000});
      const after=await app.evaluate(()=>{const q=globalThis.__quotaTrayQA;q.tray.emit('right-click');return q.popup;});
      assert.equal(after.find(row=>row.label==='立即刷新额度').enabled,true);
      assert.ok(after.some(row=>row.label==='打开 Quota Prism'));assert.ok(after.some(row=>row.label==='退出并停止监控'));
      const state=await page.evaluate(()=>window.quota.state());assert.equal(state.data.jobs.length,0);assert.deepEqual(errors,[]);
      console.log(JSON.stringify({artifact,nativeRightClickMenu:after,refreshActionVerified:true,jobs:state.data.jobs.length,errors},null,2));
    }finally{
      await app.close();
      try{fs.rmSync(temp,{recursive:true,force:true});}catch{}
    }
  })().catch(e=>{console.error(e);process.exitCode=1;});
}
