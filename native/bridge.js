(()=>{
 let sequence=0;const pending=new Map(),listeners=new Set();
 const call=(method,...args)=>new Promise(resolve=>{
  const id=++sequence;
  const timer=setTimeout(()=>{pending.delete(id);resolve({ok:false,error:'本机服务响应超时，请重新打开应用'});},90000);
  pending.set(id,{resolve,timer});window.webkit.messageHandlers.quota.postMessage({id,method,args});
 });
 window.__quotaReceive=message=>{
  if(message.event==='state'){for(const fn of listeners)fn(message.data);}
  else if(message.id!=null){const p=pending.get(message.id);if(p){clearTimeout(p.timer);pending.delete(message.id);p.resolve(message.result);}}
 };
 window.quota={platform:'darwin',state:()=>call('state'),refresh:()=>call('refresh'),threads:p=>call('threads',p),addJob:i=>call('job:add',i),toggleJob:(id,on)=>call('job:toggle',id,on),removeJob:id=>call('job:remove',id),settings:i=>call('settings',i),folder:()=>call('folder'),minimize:()=>call('window:minimize'),close:()=>call('window:close'),openProvider:id=>call('provider:open',id),onState:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
})();
