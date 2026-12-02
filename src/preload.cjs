const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('quota',{
  platform:process.platform,
  state:()=>ipcRenderer.invoke('state'),refresh:()=>ipcRenderer.invoke('refresh'),
  threads:provider=>ipcRenderer.invoke('threads',provider),
  addJob:input=>ipcRenderer.invoke('job:add',input),toggleJob:(id,on)=>ipcRenderer.invoke('job:toggle',id,on),removeJob:id=>ipcRenderer.invoke('job:remove',id),
  settings:input=>ipcRenderer.invoke('settings',input),folder:()=>ipcRenderer.invoke('folder'),
  minimize:()=>ipcRenderer.send('window:minimize'),close:()=>ipcRenderer.send('window:close'),
  openProvider:id=>ipcRenderer.invoke('provider:open',id),
  onState:callback=>{const listener=(_e,state)=>callback(state);ipcRenderer.on('state:update',listener);return()=>ipcRenderer.removeListener('state:update',listener);}
});
