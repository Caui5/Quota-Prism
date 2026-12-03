const {app,BrowserWindow,ipcMain,Tray,Menu,nativeImage,powerSaveBlocker,powerMonitor,dialog,shell,nativeTheme}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const {spawn,execFile}=require('node:child_process');
const {CodexClient,normalizeCodex}=require('./codex.cjs');
const {AntigravityClient}=require('./antigravity.cjs');
const {Store,Engine}=require('./engine.cjs');
const {validateProviderSelection}=require('./preferences.cjs');
const {buildTrayMenu}=require('./tray-menu.cjs');
app.setName('Quota Prism');
if(process.env.QUOTA_GLASS_DATA)app.setPath('userData',process.env.QUOTA_GLASS_DATA);
const isMac=process.platform==='darwin';
if(process.platform==='win32')app.setAppUserModelId('local.quotaprism.desktop');
// Match the Control Center dark glass and white label palette.
if(isMac)nativeTheme.themeSource='dark';
// Finder launches with a minimal PATH. Include standard CLI install locations.
if(isMac)process.env.PATH=[path.join(app.getPath('home'),'.local/bin'),'/opt/homebrew/bin','/usr/local/bin',process.env.PATH].filter(Boolean).join(path.delimiter);
let window,tray,trayMenu,timer,engine,quitting=false,blocker=null;
function publicState(){return {...engine.state,appVersion:app.getVersion()};}
async function refreshAll(){
  await engine.refresh();
}
const gotLock=app.requestSingleInstanceLock();
if(!gotLock)app.quit();
else{
  app.on('second-instance',()=>{window?.show();window?.focus();});
  app.whenReady().then(start).catch(error=>{dialog.showErrorBox('Quota Prism 启动失败',error.message);app.exit(1);});
}
function createIcon(){return nativeImage.createFromPath(path.join(__dirname,'../assets/icon.png'));}

function broadcast(){
  if(!engine)return;
  if(window&&!window.isDestroyed())window.webContents.send('state:update',publicState());
  const live=engine.store.data.jobs.filter(j=>j.enabled).length;
  tray?.setToolTip(`Quota Prism · ${live} 个任务监控中`);
  updateTrayMenu();
  if(engine.store.data.settings.keepAwake&&live&&blocker===null)blocker=powerSaveBlocker.start('prevent-app-suspension');
  if((!engine.store.data.settings.keepAwake||!live)&&blocker!==null){powerSaveBlocker.stop(blocker);blocker=null;}
}
function updateTrayMenu(){
  if(!tray||!engine)return;
  trayMenu=Menu.buildFromTemplate(buildTrayMenu(engine.state,{
    open:()=>{window.show();window.focus();},
    refresh:()=>refreshAll(),
    quit:()=>{quitting=true;app.quit();}
  }));
}
async function start(){
  const quotaReader=process.platform==='win32'
    ?path.join(app.isPackaged?process.resourcesPath:path.join(__dirname,'../artifacts/windows-tools'),'quota-reader.exe')
    :undefined;
  const codex=new CodexClient(),antigravity=new AntigravityClient(undefined,{quotaReader});
  const store=new Store(path.join(app.getPath('userData'),'state.json'));
  engine=new Engine(store,{codex:{usage:async()=>normalizeCodex(await codex.usage()),threads:()=>codex.threads(),resume:(...args)=>codex.resume(...args),request:(...args)=>codex.request(...args)},antigravity},broadcast);
  codex.on('notification',msg=>{
    if(msg.method==='turn/completed'){
      const job=store.data.jobs.find(j=>j.provider==='codex'&&j.threadId===msg.params?.threadId&&['running','dispatching'].includes(j.status));
      if(job){
        const status=msg.params?.turn?.status,message=msg.params?.turn?.error?.message||`Codex 执行状态：${status}`;
        engine.finish(job.id,{type:status==='completed'?'completed':'error',message,quotaBlocked:/usage.limit|rate.limit|quota.exceed|额度|配额/i.test(message)});
      }
    }
  });
  codex.on('approval',msg=>{
    const job=store.data.jobs.find(j=>j.threadId===msg.params?.threadId&&j.provider==='codex');
    if(job)engine.finish(job.id,{type:'error',message:'会话需要交互确认，请在 Codex 中处理后再启用'});
  });
  const icon=createIcon();
  window=new BrowserWindow({width:1060,height:800,minWidth:680,minHeight:560,title:'Quota Prism',icon,frame:isMac,thickFrame:isMac,titleBarStyle:isMac?'hiddenInset':undefined,trafficLightPosition:isMac?{x:22,y:25}:undefined,vibrancy:isMac?'under-window':undefined,visualEffectState:'followWindow',transparent:true,roundedCorners:true,hasShadow:isMac,backgroundColor:'#00000000',show:false,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  if(isMac)Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'Quota Prism',submenu:[{role:'about'},{type:'separator'},{role:'hide'},{role:'hideOthers'},{role:'unhide'},{type:'separator'},{role:'quit'}]},{role:'editMenu'},{role:'viewMenu'},{role:'windowMenu'}]));
  window.loadFile(path.join(__dirname,'ui/index.html'));
  window.once('ready-to-show',()=>{if(!process.argv.includes('--hidden'))window.show();});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',e=>e.preventDefault());
  window.on('close',e=>{if(!quitting){e.preventDefault();window.hide();}});
  // Windows logout/shutdown must bypass close-to-tray behavior.
  window.on('query-session-end',()=>{quitting=true;});
  window.on('session-end',()=>{quitting=true;engine.stopped=true;clearTimeout(timer);store.save();codex.close();antigravity.close();});
  const trayIcon=(isMac?createIcon(true):icon).resize({width:isMac?18:24,height:isMac?18:24});
  if(isMac)trayIcon.setTemplateImage(true);
  tray=new Tray(trayIcon);
  tray.on('click',()=>{updateTrayMenu();tray.popUpContextMenu(trayMenu);});
  updateTrayMenu();
  // Build again on right-click so the menu always uses the latest snapshot.
  // Electron Menu is drawn by Windows itself. Keep the tray menu native;
  // the plum glass stylesheet applies only to the app window.
  // Use one explicit popup instead of also registering an automatic context menu.
  tray.on('right-click',()=>{updateTrayMenu();tray.popUpContextMenu(trayMenu);});
  tray.on('double-click',()=>{window.show();window.focus();});
  const safe=fn=>async(_event,...args)=>{try{return {ok:true,data:await fn(...args)};}catch(e){return {ok:false,error:e.message};}};
  ipcMain.handle('state',safe(()=>publicState()));
  ipcMain.handle('refresh',safe(async()=>{await refreshAll();return publicState();}));
  ipcMain.handle('threads',safe(async p=>{
    if(p==='codex'){const t=await codex.threads();return (t.data||[]).filter(t=>!t.ephemeral).map(t=>({id:t.id,name:t.name||t.preview?.slice(0,100)||t.id,cwd:t.cwd||'',status:t.status?.type||'unknown'}));}
    if(p==='antigravity')return antigravity.threads();
    throw new Error('未知的服务');
  }));
  ipcMain.handle('job:add',safe(input=>engine.addJob(input)));
  ipcMain.handle('job:toggle',safe((id,on)=>engine.toggle(id,on)));
  ipcMain.handle('job:remove',safe(id=>engine.remove(id)));
  ipcMain.handle('folder',safe(async()=>{const r=await dialog.showOpenDialog(window,{properties:['openDirectory']});return r.canceled?null:r.filePaths[0];}));
  ipcMain.handle('settings',safe(input=>{
    const s=store.data.settings;
  if(input.visibleProviders!=null)s.visibleProviders=validateProviderSelection(input.visibleProviders);
    if(input.pollSeconds!=null)s.pollSeconds=Math.max(30,Math.min(600,Number(input.pollSeconds)||60));
    if(input.graceSeconds!=null)s.graceSeconds=Math.max(0,Math.min(300,Number(input.graceSeconds)||0));
    if(input.keepAwake!=null)s.keepAwake=!!input.keepAwake;
    if(input.launchAtLogin!=null && !!input.launchAtLogin!==s.launchAtLogin){
      if(!app.isPackaged)throw new Error('请在打包后的 Windows 程序中设置登录启动');
      app.setLoginItemSettings({name:'Quota Prism',openAtLogin:!!input.launchAtLogin,path:process.env.PORTABLE_EXECUTABLE_FILE||process.execPath,args:['--hidden']});
      s.launchAtLogin=!!input.launchAtLogin;
    }
    store.save();schedule();broadcast();if(input.visibleProviders!=null)refreshAll();return s;
  }));
  ipcMain.handle('provider:open',safe(async id=>{
    if(id==='codex')return shell.openExternal('codex://');
    if(id==='antigravity'){
      if(isMac)return new Promise((resolve,reject)=>execFile('/usr/bin/open',['-a','Antigravity'],error=>error?reject(new Error('无法打开 Antigravity，请确认已安装')):resolve()));
      const exe=path.join(process.env.LOCALAPPDATA||'','Programs/antigravity/Antigravity.exe');
      if(!fs.existsSync(exe))throw new Error('没有找到 Antigravity 桌面端');
      const child=spawn(exe,[],{detached:true,windowsHide:true,stdio:'ignore'});child.on('error',()=>{});child.unref();
    }
  }));
  ipcMain.on('window:minimize',()=>window.minimize());ipcMain.on('window:close',()=>window.hide());
  powerMonitor.on('resume',()=>{if(!quitting)refreshAll();});
  schedule();refreshAll();
  app.on('before-quit',()=>{quitting=true;engine.stopped=true;clearTimeout(timer);store.save();codex.close();antigravity.close();});
}
function schedule(){clearTimeout(timer);if(!quitting)timer=setTimeout(async()=>{try{await refreshAll();}finally{schedule();}},engine.store.data.settings.pollSeconds*1000);}
app.on('window-all-closed',()=>{});

app.on('activate',()=>{window?.show();window?.focus();});
