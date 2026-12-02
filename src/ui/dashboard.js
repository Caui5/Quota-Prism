function quotaGroups(){
 const all=[];
 for(const id of visibleProviders()){
  const snapshot=state.providers[id],name=id==='codex'?'Codex':'Antigravity';
  const groups=snapshot?.groups?.length?snapshot.groups:[{id,name:'',windows:[{name:'5 小时额度',durationMinutes:300,remaining:null},{name:'周额度',durationMinutes:10080,remaining:null}]}];
  for(const group of groups)all.push({id,name,snapshot,group,windows:[...(group.windows||[])].sort((a,b)=>(a.durationMinutes||Infinity)-(b.durationMinutes||Infinity))});
 }
 return all.sort((a,b)=>Math.min(...a.windows.map(w=>validQuota(w.remaining)?w.remaining:101),101)-Math.min(...b.windows.map(w=>validQuota(w.remaining)?w.remaining:101),101));
}
function validQuota(value){return typeof value==='number'&&Number.isFinite(value);}
function quotaPercent(value){if(!validQuota(value))return '—';return value>0&&value<.1?'<0.1%':new Intl.NumberFormat('zh-CN',{maximumFractionDigits:1}).format(value)+'%';}
function windowName(window){return window.durationMinutes===300?'5 小时':window.durationMinutes>=10000?'7 天':window.name||'额度';}
function timeOnly(at){return at?new Date(at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'等待同步';}
function groupName(entry){return entry.id==='codex'&&entry.group.name?.toLowerCase()==='codex'?'':entry.group.name||'';}
function providerCell(entry){
 const plan=entry.group.plan;
 return `<div class="provider-cell"><div class="provider-icon">${icon(entry.id)}</div><div><div class="provider-name">${entry.name}</div>${groupName(entry)?`<div class="provider-subtitle">${escape(groupName(entry))}</div>`:''}${plan?`<span class="plan-badge">${escape(plan.toUpperCase())}</span>`:''}${entry.snapshot?.status==='error'?'<div class="provider-error">读取失败 · 上次记录</div>':''}</div></div>`;
}
function resetText(window){return window.resetsAt?`<span data-countdown="${escape(window.resetsAt)}">${countdown(window.resetsAt)}</span><small>${date(window.resetsAt)}</small>`:validQuota(window.remaining)?'<span>使用后开始计时</span>':'<span>等待服务数据</span>';}
function renderQuotaTable(){
 const groups=quotaGroups(),selected=visibleProviders(),total=selected.length,connected=selected.filter(id=>state.providers[id]?.status==='connected').length;
 const bodies=groups.map(entry=>`<tbody class="${entry.id} ${entry.snapshot?.status==='error'?'stale':''}">${entry.windows.length?entry.windows.map((window,index)=>{
  const low=validQuota(window.remaining)&&window.remaining<=10;
  return `<tr class="${index===0?'group-first':''} ${index===entry.windows.length-1?'group-last':''}">${index===0?`<td rowspan="${entry.windows.length}">${providerCell(entry)}</td>`:''}<td class="table-window">${windowName(window)}</td><td><div class="quota-value-row"><div class="quota-bar ${low?'low':''}" role="meter" aria-label="${entry.name} ${escape(groupName(entry))} ${windowName(window)}剩余" aria-valuemin="0" aria-valuemax="100" ${validQuota(window.remaining)?`aria-valuenow="${window.remaining}"`:''}><span style="width:${validQuota(window.remaining)?Math.max(0,Math.min(100,window.remaining)):0}%"></span></div><span class="quota-value ${low?'low':''}">${quotaPercent(window.remaining)}</span></div></td><td class="quota-reset">${resetText(window)}</td></tr>`;
 }).join(''):`<tr class="group-first group-last"><td>${providerCell(entry)}</td><td colspan="3" class="muted">暂无可用的额度窗口</td></tr>`}</tbody>`).join('');
 return `<section class="quota-panel glass quota-card" aria-label="全部额度窗口"><div class="panel-heading"><div><h2>额度窗口</h2><p>所有模型组的五小时与周额度</p></div><span class="badge ${connected===total?'live':'warning'}">${state.polling?'同步中':connected===total?'实时数据':`${connected}/${total} 已连接`}</span></div><table class="quota-table"><caption class="sr-only">所选 AI 各额度窗口的剩余百分比与重置时间</caption><colgroup><col><col><col><col></colgroup><thead><tr><th>应用 / 模型组</th><th>窗口</th><th>剩余额度</th><th>重置倒计时</th></tr></thead>${bodies}</table><div class="source-note"><span>来源：Codex App Server · Antigravity CLI</span><span>${selected.map(id=>`${id==='codex'?'Codex':'Antigravity'} ${timeOnly(state.providers[id]?.updatedAt)}`).join(' · ')}</span></div></section>`;
}
function segmentedMeter(window){
 const value=validQuota(window.remaining)?Math.max(0,Math.min(100,window.remaining)):0;
 return `<div class="segmented-meter" role="meter" aria-label="${windowName(window)}剩余额度" aria-valuemin="0" aria-valuemax="100" ${validQuota(window.remaining)?`aria-valuenow="${value}"`:''}>${Array.from({length:14},(_,i)=>`<span class="meter-segment"><span style="width:${Math.max(0,Math.min(100,(value-i*100/14)*14))}%"></span></span>`).join('')}</div>`;
}
function renderLimits(){
 return header('额度详情','按应用查看每个模型组的额度窗口。',`<button class="button secondary" data-refresh ${state.polling?'disabled':''}>${icon('refresh',state.polling?'spin':'')}同步额度</button>`)+`<div class="limits-grid ${visibleProviders().length===1?'single-provider':''}">${visibleProviders().map(id=>{
  const snapshot=state.providers[id],entries=quotaGroups().filter(e=>e.id===id),name=id==='codex'?'Codex':'Antigravity';
  return `<article class="quota-card glass ${id}"><div class="limits-card-top"><div class="provider-icon">${icon(id)}</div><h2>${name}</h2>${entries[0]?.group.plan?`<span class="plan-badge">${escape(entries[0].group.plan.toUpperCase())}</span>`:''}</div>${entries.map(entry=>`<div class="limit-group">${groupName(entry)?`<div class="limit-group-name">${escape(groupName(entry))}</div>`:''}${entry.windows.map(window=>`<div class="window-meter ${validQuota(window.remaining)&&window.remaining<=10?'low':''}"><div class="window-meter-title"><span>${windowName(window)}</span><strong>${quotaPercent(window.remaining)} 剩余</strong></div>${segmentedMeter(window)}<div class="reset-line">${icon('refresh')}${window.resetsAt?`<span><span data-countdown="${escape(window.resetsAt)}">${countdown(window.resetsAt)}</span>后重置 · ${date(window.resetsAt)}</span>`:'使用后开始计时'}</div></div>`).join('')||'<p class="muted">暂无额度窗口</p>'}</div>`).join('')}<div class="limit-status ${snapshot?.status==='error'?'error':''}">${icon(snapshot?.status==='error'?'info':'check')}${snapshot?.status==='error'?'读取失败，以上为上次记录':snapshot?.status==='connected'?'已同步 · '+timeOnly(snapshot.updatedAt):'正在连接服务'}</div>${snapshot?.status==='error'?`<p class="usage-footnote">${escape(snapshot.error)}</p><button class="text-button" data-open="${id}">打开 ${name}${icon('external')}</button>`:''}</article>`;
 }).join('')}</div><div class="help-bar limits-note">${icon('info')}<span>百分比表示窗口内的剩余额度。周额度用完时，五小时窗口重置仍不能继续；重置时间以服务返回的数据为准。</span></div>`;
}
