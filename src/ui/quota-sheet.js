function selectedQuotaGroup(id){
 const entries=quotaGroups().filter(entry=>entry.id===id);
 const selected=entries.find(entry=>entry.group.id===groups[id])||entries[0];
 if(selected)groups[id]=selected.group.id;
 return {selected,entries};
}
function arcPath(radius){
 const start=135*Math.PI/180,end=405*Math.PI/180;
 return `M ${(90+radius*Math.cos(start)).toFixed(3)} ${(90+radius*Math.sin(start)).toFixed(3)} A ${radius} ${radius} 0 1 1 ${(90+radius*Math.cos(end)).toFixed(3)} ${(90+radius*Math.sin(end)).toFixed(3)}`;
}
function quotaArc(window,radius,secondary=false){
 const known=validQuota(window?.remaining),value=known?Math.max(0,Math.min(100,window.remaining)):0;
 const low=known&&value<=10,critical=known&&value<=0;
 return `<path class="dial-track ${secondary?'inner':''}" d="${arcPath(radius)}"/><path class="dial-progress ${secondary?'inner':''} ${critical?'critical':low?'low':''} ${known?'':'unknown'}" d="${arcPath(radius)}" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100-value}"/>`;
}
function gaugeReset(window,label){
 if(!window||!validQuota(window.remaining))return `<div class="gauge-reset muted"><span>${label}</span><span>等待读取</span></div>`;
 return `<div class="gauge-reset"><span>${label}</span><span>${window.resetsAt?`<span data-countdown="${escape(window.resetsAt)}">${countdown(window.resetsAt)}</span>后重置`:'使用后开始计时'}</span></div>`;
}
function gaugeProvider(id){
 const {selected,entries}=selectedQuotaGroup(id),snapshot=state.providers[id];
 const name=id==='codex'?'Codex':'Antigravity';
 const short=selected?.windows.find(window=>window.durationMinutes===300)||selected?.windows.find(window=>window.durationMinutes<10000);
 const week=selected?.windows.find(window=>window.durationMinutes>=10000);
 const status=snapshot?.status==='error'?'读取失败 · 显示上次记录':snapshot?.status==='connected'?`更新于 ${timeOnly(snapshot.updatedAt)}`:'正在连接服务';
 return `<article class="gauge-provider quota-card ${id}" aria-label="${name} 额度">
  <div class="gauge-meta"><span class="provider-plan">${selected?.group.plan?escape(selected.group.plan.toUpperCase()):id==='codex'?'ChatGPT 账号':'Google 账号'}</span><span class="gauge-connection ${snapshot?.status==='error'?'error':''}"><i class="status-dot"></i>${snapshot?.status==='error'?'读取失败':snapshot?.status==='connected'?'已连接':'连接中'}</span></div>
  <div class="dial-area ${snapshot?.status==='error'?'stale':''}" role="img" aria-label="${name} 五小时剩余 ${quotaPercent(short?.remaining)}，周剩余 ${quotaPercent(week?.remaining)}">
   <svg class="paired-dial" viewBox="0 0 180 180" aria-hidden="true">${quotaArc(short,75)}${quotaArc(week,61,true)}</svg>
   <div class="dial-readout" aria-hidden="true"><div class="dial-provider-icon">${icon(id)}</div><div class="dial-primary ${validQuota(short?.remaining)&&short.remaining<=10?'low':''}">${quotaPercent(short?.remaining)} <small>5h</small></div><div class="dial-secondary ${validQuota(week?.remaining)&&week.remaining<=10?'low':''}">${quotaPercent(week?.remaining)} <small>7d</small></div></div>
   <button class="dial-refresh icon-button" data-refresh aria-label="同步 ${name} 额度" ${state.polling?'disabled':''}>${icon('refresh',state.polling?'spin':'')}</button>
  </div>
  <h2 class="gauge-provider-name">${name}</h2>
  <div class="gauge-group">${entries.length>1?`<select data-group="${id}" aria-label="${name} 模型额度分组">${entries.map(entry=>`<option value="${escape(entry.group.id)}" ${entry.group.id===groups[id]?'selected':''}>${escape(entry.group.name||entry.group.id)}</option>`).join('')}</select>`:`<span>${escape(id==='codex'?'ChatGPT 订阅额度':selected?.group.name||'模型额度')}</span>`}</div>
  <div class="gauge-resets">${gaugeReset(short,'5 小时')}${gaugeReset(week,'周额度')}</div>
  <div class="gauge-freshness ${snapshot?.status==='error'?'error':''}">${escape(status)}</div>
 </article>`;
}
function renderGaugeOverview(){
 const active=state.jobs.filter(job=>job.enabled).slice(0,2);
 return `<div class="sheet-heading"><div><h1>剩余额度</h1></div><div class="dial-legend"><span><i></i>5 小时</span><span class="inner"><i></i>周额度</span><small>显示剩余</small><button class="button secondary" data-add>${icon('plus')}自动继续</button></div></div>
 <section class="gauge-sheet ${visibleProviders().length===1?'single-provider':''}" aria-label="五小时与周额度双环仪表">${visibleProviders().map(gaugeProvider).join('')}</section>
 <div class="sheet-lower-grid"><section class="sheet-jobs"><div class="card-heading"><h3>自动继续</h3><button class="text-button" data-view="jobs">管理任务 ${icon('arrow')}</button></div>${active.length?active.map(job=>jobRow(job)).join(''):`<p class="sheet-empty">额度恢复后，向选定的项目发送继续消息。</p><button class="button primary" data-add>${icon('plus')}添加项目</button>`}</section></div>`;
}
