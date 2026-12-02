const {displayProviders}=require('./preferences.cjs');
function menuText(value){
  // Windows treats ampersands as keyboard mnemonics in native menu labels.
  return String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,70).replace(/&/g,'&&');
}
function percent(value){
  if(typeof value!=='number'||!Number.isFinite(value))return '—';
  const remaining=Math.max(0,Math.min(100,value));
  if(remaining>0&&remaining<0.1)return '<0.1%';
  return new Intl.NumberFormat('zh-CN',{maximumFractionDigits:1}).format(remaining)+'%';
}
function windowLabel(window){
  if(window.durationMinutes===300)return '5 小时';
  if(window.durationMinutes>=10000)return '周';
  return menuText(window.name||'额度');
}
function updatedAt(value){
  const date=new Date(value);
  return value&&Number.isFinite(date.valueOf())?date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'';
}
function providerRows(id,name,state){
  const snapshot=state.providers?.[id];
  const groups=snapshot?.groups||[];
  const time=updatedAt(snapshot?.updatedAt);
  let status=snapshot?.status==='error'?(groups.length?'读取失败 · 上次数据':'读取失败'):
    state.polling?'正在同步':snapshot?.status==='connected'?'已连接':'等待读取';
  if(time)status+=` · ${time} 更新`;
  const rows=[{label:`${name} · ${status}`,enabled:false}];
  if(!groups.length){
    rows.push({label:`  ${snapshot?.status==='error'?'暂无额度数据':state.polling?'正在读取额度…':'等待读取额度'}`,enabled:false});
    return rows;
  }
  for(const group of groups){
    const windows=[...(group.windows||[])].sort((a,b)=>(a.durationMinutes??Infinity)-(b.durationMinutes??Infinity));
    const values=windows.map(window=>`${windowLabel(window)}剩余 ${percent(window.remaining)}`).join(' · ')||'暂无额度数据';
    const showName=groups.length>1||id==='antigravity';
    rows.push({label:`  ${showName?menuText(group.name||group.id||'额度分组')+' · ':''}${values}`,enabled:false});
  }
  return rows;
}
function buildTrayMenu(state,actions){
  const live=(state.jobs||[]).filter(job=>job.enabled).length;
  return [
    {label:'打开 Quota Prism',click:actions.open},
    {type:'separator'},
    ...displayProviders(state.settings).flatMap(id=>[...providerRows(id,id==='codex'?'Codex':'Antigravity',state),{type:'separator'}]),
    {label:`${live} 个自动继续任务监控中`,enabled:false},
    {label:state.polling?'正在刷新额度…':'立即刷新额度',enabled:!state.polling,click:actions.refresh},
    {type:'separator'},
    {label:'退出并停止监控',click:actions.quit}
  ];
}
module.exports={buildTrayMenu};
