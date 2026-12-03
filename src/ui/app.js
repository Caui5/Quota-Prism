document.body.classList.toggle('mac',window.quota.platform==='darwin');
if(window.quota.platform==='win32')document.querySelector('#app-theme').href='windows.css';
const trayName=window.quota.platform==='darwin'?'菜单栏':'系统托盘';
document.querySelector('#close').setAttribute('aria-label',`收起到${trayName}`);
document.querySelector('footer span:last-child').textContent=`关闭窗口后仍在${trayName}守候`;
const icons={
 grid:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
 play:'<path d="m9 5 10 7-10 7Z"/>',pause:'<path d="M9 5v14M15 5v14"/>',clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
 settings:'<path d="m10 3-.5 3-2 1.2L5 6 3 9l2 2v2l-2 2 2 3 2.5-1.2L10 18l.5 3h3l.5-3 2.5-1.2L19 18l2-3-2-2v-2l2-2-2-3-2.5 1.2L14 6l-.5-3Z"/><circle cx="12" cy="12" r="3"/>',
 refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/>',plus:'<path d="M12 5v14M5 12h14"/>',x:'<path d="m6 6 12 12M6 18 18 6"/>',minus:'<path d="M5 12h14"/>',
 arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',check:'<path d="m5 12 4 4L19 6"/>',shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-5"/>',
 moon:'<path d="M20 13a8 8 0 1 1-9-9 6 6 0 0 0 9 9Z"/>',bolt:'<path d="m13 2-9 12h7l-1 8 10-12h-7Z"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.1"/>',trash:'<path d="M4 6h16M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6M14 10v6"/>',
 codex:'<path d="m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16"/>',antigravity:'<path d="M4 19 12 4l8 15M7.5 13h9M9 19h6"/>',history:'<path d="M3 10a9 9 0 1 1 2 9M3 4v6h6M12 7v5l4 2"/>',external:'<path d="M14 3h7v7m0-7-11 11M10 4H4v16h16v-6"/>'
};
const icon=(name,cls='')=>`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${icons[name]||icons.info}</svg>`;
const $=s=>document.querySelector(s);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state={providers:{},jobs:[],logs:[],settings:{pollSeconds:60,graceSeconds:30}},view='overview',groups={},threadCache=[],threadRequest=0,toastTimer;
const titles={overview:'额度总览',limits:'额度详情',jobs:'自动继续',logs:'活动记录',settings:'偏好设置'};
const statusNames={armed:'监控中',waiting:'等待恢复',dispatching:'正在发送',running:'执行中',completed:'已完成',paused:'已暂停',attention:'需要处理',cooldown:'缓冲中'};
for(const [v,i] of Object.entries({overview:'grid',limits:'clock',jobs:'play',logs:'history',settings:'settings'}))$(`#nav-${v}`).innerHTML=icon(i)+titles[v]+(v==='jobs'?'<span class="nav-count" id="job-count">0</span>':'');
$('#minimize').innerHTML=icon('minus');$('#close').innerHTML=icon('x');$('#close-dialog').innerHTML=icon('x');$('#reload-threads').innerHTML=icon('refresh');
$('#sidebar-sync-icon').innerHTML=icon('refresh');
document.body.classList.toggle('solid',localStorage.getItem('solid')==='true');
async function call(p){const r=await p;if(!r.ok)throw new Error(r.error||'操作失败');return r.data;}
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),4500);}
function fmt(n){return typeof n==='number'?`${Math.round(n)}`:'—';}
function date(value){if(!value)return '使用后开始计时';const t=new Date(value);return Number.isFinite(t.valueOf())?t.toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'等待服务返回时间';}
function countdown(at){if(!at)return '等待开始';const diff=Date.parse(at)-Date.now();if(diff<=0)return '正在复查';const m=Math.ceil(diff/60000),d=Math.floor(m/1440),h=Math.floor((m%1440)/60),min=m%60;return d?`${d}天 ${h}小时`:h?`${h}小时 ${min}分`:`${min}分钟`;}
function quotaCard(id){
 const p=state.providers[id],connected=p?.status==='connected',name=id==='codex'?'Codex':'Antigravity';
 const list=p?.groups||[],g=list.find(g=>g.id===groups[id])||list[0];if(g)groups[id]=g.id;
 const short=g?.windows.find(w=>w.durationMinutes===300)||g?.windows.find(w=>w.durationMinutes<10000),week=g?.windows.find(w=>w.durationMinutes>=10000);
 const remaining=short?.remaining,wr=week?.remaining,low=(typeof remaining==='number'&&remaining<=10);
 const options=list.map(g=>`<option value="${escape(g.id)}" ${g.id===groups[id]?'selected':''}>${escape(g.name)}</option>`).join('');
 return `<article class="quota-card glass ${id} ${low?'low':''}" aria-label="${name} 额度">
 <div class="card-top"><div class="provider-icon">${icon(id)}</div><div><div class="provider-name">${name}</div><div class="provider-subtitle">${id==='codex'?'ChatGPT 账号 · '+escape(g?.plan?.toUpperCase()||'本地登录'):'Google 账号 · 共享模型额度'}</div></div><div class="connection ${p?.status==='error'?'error':''}"><i class="status-dot"></i>${connected?'已连接':p?.status==='error'?'连接异常':'连接中'}</div></div>
 <div class="group-select"><span>${id==='codex'?'订阅额度':'模型分组'}</span>${list.length>1?`<select data-group="${id}" aria-label="${name} 模型额度分组">${options}</select>`:`<span>${escape(g?.name||'等待额度数据')}</span>`}</div>
 <div class="quota-main ${!connected?'stale':''}"><div><div class="metric-label">5 小时剩余</div><div class="big-number">${fmt(remaining)}<small>%</small></div><div class="metric-foot">${short?.resetsAt?`<b data-countdown="${escape(short.resetsAt)}">${countdown(short.resetsAt)}</b> 后重置`:'等待额度窗口开启'}</div></div>
 <div class="quota-ring"><svg viewBox="0 0 110 110"><circle class="track" cx="55" cy="55" r="44"/><circle class="progress" cx="55" cy="55" r="44" stroke-dasharray="276.46" stroke-dashoffset="${276.46*(1-(remaining??0)/100)}"/></svg><div class="ring-center">${icon(id==='codex'?'bolt':'antigravity')}</div></div></div>
 <div class="week-block ${!connected?'stale':''}"><div class="week-heading"><span>周额度剩余</span><b>${fmt(wr)}<small>%</small></b></div><div class="meter"><span style="width:${wr??0}%"></span></div><div class="week-foot"><span>${date(week?.resetsAt)}${week?.resetsAt?' 重置':''}</span><span>${connected?'实时读取':p?.updatedAt?'上次记录':'等待连接'}</span></div></div>
 ${p?.status==='error'?`<div class="card-error">${escape(p.error)} <button data-open="${id}">打开应用</button></div>`:''}</article>`;
}
function emptyJobs(full=false){return `<div class="empty-state"><div class="empty-icon">${icon('play')}</div><h3>没有启用的继续任务</h3><p>选择项目会话，在额度耗尽并恢复后发送继续消息。</p><button class="button secondary" data-add>${icon('plus')}添加${full?'自动继续任务':'项目'}</button></div>`;}
function jobRow(job,full=false){return `<div class="job-row ${escape(job.provider)}"><div class="job-icon">${icon(job.provider)}</div><div class="job-body"><h3 title="${escape(job.title)}">${escape(job.title)}</h3><p>${job.provider==='codex'?'Codex':'Antigravity'} · ${escape(job.detail||'')}</p>${job.resumeAfter&&job.status==='waiting'?`<p>预计 ${date(job.resumeAfter)} 后复查额度</p>`:''}${full?`<p class="job-message">${escape(job.message)}</p><p>${job.repeat?'每次耗尽后继续':'仅执行一次'} · ${job.lastSentAt?'上次发送 '+date(job.lastSentAt):'尚未发送'} · 会话 ${escape(job.threadId)}</p>`:''}</div><div class="job-actions"><span class="job-status ${escape(job.status)}">${statusNames[job.status]||job.status}</span><button class="icon-button" data-toggle="${job.id}" title="${job.enabled?'暂停任务，运行中的项目会被中断':'重新启用，等待下一次耗尽'}" aria-label="${job.enabled?'暂停':'启用'} ${escape(job.title)}" ${job.status==='dispatching'?'disabled':''}>${icon(job.enabled?'pause':'play')}</button>${full?`<button class="icon-button danger" data-remove="${job.id}" aria-label="删除 ${escape(job.title)}">${icon('trash')}</button>`:''}</div></div>`;}
function header(title,description,actions=''){return `<div class="page-head"><div><h1>${title}</h1><p>${description}</p></div><div class="head-actions">${actions}</div></div>`;}
function visibleProviders(){
 const selected=state.settings?.visibleProviders;
 const ids=['codex','antigravity'].filter(id=>Array.isArray(selected)?selected.includes(id):true);
 return ids.length?ids:['codex','antigravity'];
}
function render(){
 $('#crumb').textContent=titles[view];document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);if(b.dataset.view===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
 const count=state.jobs.filter(j=>j.enabled).length;$('#job-count').textContent=count;
 const displayed=visibleProviders(),total=displayed.length,connected=displayed.filter(id=>state.providers[id]?.status==='connected').length;
 $('#sidebar-sync-status').textContent=state.polling?'正在同步额度':connected===total?'所选服务已连接':`${connected}/${total} 个服务已连接`;
 $('#sidebar-status-dot').classList.toggle('error',!state.polling&&connected<total);
 $('#sidebar-sync-icon svg').classList.toggle('spin',state.polling);
 $('#footer-status').textContent=state.polling?'正在同步额度…':`${connected}/${total} 个服务已连接 · 每 ${state.settings.pollSeconds||60} 秒同步`;
 if(view==='overview'){
   $('#content').innerHTML=renderGaugeOverview();
 }else if(view==='limits'){
   $('#content').innerHTML=renderLimits();

 }else if(view==='jobs'){
   $('#content').innerHTML=header('自动继续','管理额度恢复后要继续执行的项目。',`<button class="button primary" data-add>${icon('plus')}添加项目</button>`)+
   `<div class="help-bar">${icon('info')}<span>任务在检测到额度用完后进入等待。恢复后先复查额度，再向选定会话发送消息。电脑睡眠期间暂停，唤醒后继续检查。</span></div><div class="all-jobs">${state.jobs.length?state.jobs.map(j=>`<section class="section-card glass">${jobRow(j,true)}</section>`).join(''):`<section class="section-card glass">${emptyJobs(true)}</section>`}</div>`;
 }else if(view==='logs'){
   $('#content').innerHTML=header('活动记录','查看任务启用、等待、发送和完成的记录。')+`<section class="section-card glass">${state.logs.length?state.logs.map(l=>`<div class="log-row ${escape(l.level)}">${icon(l.level==='success'?'check':l.level==='error'?'info':'clock')}<div><p>${escape(l.message)}</p><time>${new Date(l.at).toLocaleString('zh-CN',{hour12:false})}</time></div></div>`).join(''):`<div class="empty-state"><div class="empty-icon">${icon('history')}</div><h3>还没有活动记录</h3><p>添加任务后，启用、暂停和执行的记录会出现在这里。</p></div>`}</section>`;
 }else{
   $('#content').innerHTML=header('偏好设置','按你的节奏，让它安静地在后台运行。')+`<div class="settings-grid"><form id="settings-form" class="section-card glass"><h3>监控与运行</h3>
   <label class="setting-row"><span><b>显示的 AI 服务</b><p>应用于主界面和${trayName}；已有自动继续任务保持运行。</p></span><select name="providerDisplay" aria-label="显示的 AI 服务"><option value="all" ${visibleProviders().length===2?'selected':''}>Codex 和 Antigravity</option><option value="codex" ${visibleProviders().length===1&&visibleProviders()[0]==='codex'?'selected':''}>仅 Codex</option><option value="antigravity" ${visibleProviders().length===1&&visibleProviders()[0]==='antigravity'?'selected':''}>仅 Antigravity</option></select></label>
   <label class="setting-row"><span><b>额度同步间隔</b><p>定时同步最新额度</p></span><select name="pollSeconds">${[30,60,120,300,600].map(n=>`<option value="${n}" ${state.settings.pollSeconds===n?'selected':''}>${n<60?n+' 秒':n/60+' 分钟'}</option>`).join('')}</select></label>
   <label class="setting-row"><span><b>重置后缓冲时间</b><p>给服务一点时间同步新的额度窗口</p></span><select name="graceSeconds">${[0,30,60,120,300].map(n=>`<option value="${n}" ${state.settings.graceSeconds===n?'selected':''}>${n} 秒</option>`).join('')}</select></label>
   <label class="setting-row"><span><b>登录后自动启动</b><p>启动后收起到${trayName}</p></span><input name="launchAtLogin" type="checkbox" role="switch" ${state.settings.launchAtLogin?'checked':''}></label>
   <label class="setting-row"><span><b>监控时保持电脑唤醒</b><p>有启用的任务时，阻止系统自动睡眠</p></span><input name="keepAwake" type="checkbox" role="switch" ${state.settings.keepAwake?'checked':''}></label>
   <label class="setting-row"><span><b>减少透明效果</b><p>使用更实的面板，提高阅读对比</p></span><input name="solid" type="checkbox" role="switch" ${document.body.classList.contains('solid')?'checked':''}></label>
   <button class="button primary settings-save" type="submit">保存设置</button></form>
   <section class="section-card glass"><div class="about-logo"><img src="prism.svg" alt="Quota Prism 图标"></div><h3>Quota Prism</h3><p class="muted">版本 ${escape(state.appVersion||'1.5.0')} · ${window.quota.platform==='darwin'?'原生 WebKit':'Windows'}</p><p class="about-copy">通过本机 Codex 和 Antigravity CLI 读取你已登录账号的额度。软件不要求输入密码，不保存登录令牌。<br><br>关闭窗口会收起到${trayName}。需要完全退出时，右键${trayName}图标选择“退出并停止监控”。</p><div class="about-links"><button class="button secondary" data-open="codex">${icon('codex')}打开 Codex ${icon('external')}</button><button class="button secondary" data-open="antigravity">${icon('antigravity')}打开 Antigravity ${icon('external')}</button></div></section></div>`;
 }
}
function applyState(next){state=next;if(view!=='settings'||!$('#settings-form')?.contains(document.activeElement))render();else $('#footer-status').textContent=state.polling?'正在同步额度…':'设置尚未保存';}
function fillGroups(){const p=$('#job-provider').value;$('#job-group').innerHTML=(state.providers[p]?.groups||[]).map(g=>`<option value="${escape(g.id)}">${escape(g.name)}</option>`).join('')||'<option value="">请先连接并同步额度</option>';}
async function loadThreads(){
 const req=++threadRequest,provider=$('#job-provider').value;$('#job-thread').innerHTML='<option value="">正在读取本机会话…</option>';$('#thread-status').textContent='';$('#reload-threads').disabled=true;
 try{const list=await call(window.quota.threads(provider));if(req!==threadRequest)return;threadCache=list;$('#job-thread').innerHTML='<option value="">选择要继续的项目会话</option>'+list.map(t=>`<option value="${escape(t.id)}">${escape(t.name)}</option>`).join('');$('#thread-status').textContent=`${list.length} 个会话`;
 }catch(e){if(req!==threadRequest)return;threadCache=[];$('#job-thread').innerHTML='<option value="">读取失败，可手动填写会话 ID</option>';$('#thread-status').textContent=e.message;}finally{if(req===threadRequest)$('#reload-threads').disabled=false;}
}
async function openDialog(provider){$('#job-form').reset();const visible=visibleProviders();$('#job-provider').innerHTML=visible.map(id=>`<option value="${id}">${id==='codex'?'Codex · ChatGPT 账号':'Antigravity'}</option>`).join('');$('#manual-fields').hidden=true;$('#manual-thread').required=false;$('#job-thread').required=true;$('#form-error').textContent='';$('#job-provider').value=visible.includes(provider)?provider:visible[0];fillGroups();$('#job-dialog').showModal();loadThreads();}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 try{
 if(b.dataset.view){view=b.dataset.view;render();$('#content').scrollTop=0;}
 if(b.hasAttribute('data-add'))openDialog();
 if(b.hasAttribute('data-refresh')){await call(window.quota.refresh());toast('额度已同步');}
 if(b.dataset.open)await call(window.quota.openProvider(b.dataset.open));
 if(b.dataset.toggle){const j=state.jobs.find(j=>j.id===b.dataset.toggle);await call(window.quota.toggleJob(j.id,!j.enabled));toast(j.enabled?'已暂停自动继续':'已重新启用监控');}
 if(b.dataset.remove){const j=state.jobs.find(j=>j.id===b.dataset.remove);if(confirm(`删除「${j.title}」的自动继续任务？${j.status==='running'?'正在执行的项目也会中断。':''}`)){await call(window.quota.removeJob(j.id));toast('任务已删除');}}
 }catch(err){toast(err.message);}
});
document.addEventListener('change',e=>{if(e.target.dataset.group){groups[e.target.dataset.group]=e.target.value;render();}});
$('#minimize').onclick=()=>window.quota.minimize();$('#close').onclick=()=>window.quota.close();
for(const id of ['close-dialog','cancel-dialog'])$('#'+id).onclick=()=>$('#job-dialog').close();
$('#job-provider').onchange=()=>{fillGroups();loadThreads();};$('#reload-threads').onclick=loadThreads;
$('#manual-id').onchange=e=>{const on=e.target.checked;$('#manual-fields').hidden=!on;$('#job-thread').disabled=on;$('#job-thread').required=!on;$('#manual-thread').required=on;};
$('#job-form').onsubmit=async e=>{
 e.preventDefault();const form=e.target,data=Object.fromEntries(new FormData(form));const manual=$('#manual-id').checked;
 if(manual){data.threadId=$('#manual-thread').value.trim();data.title=$('#manual-title').value.trim()||data.threadId;}else{const t=threadCache.find(t=>t.id===data.threadId);data.title=t?.name;data.cwd=t?.cwd;}
 data.repeat=form.elements.repeat.checked;$('#save-job').disabled=true;$('#form-error').textContent='';
 try{await call(window.quota.addJob(data));$('#job-dialog').close();toast('自动继续已启用，检测到额度耗尽后会等待恢复');await call(window.quota.refresh());}catch(err){$('#form-error').textContent=err.message;}finally{$('#save-job').disabled=false;}
};
document.addEventListener('submit',async e=>{if(e.target.id!=='settings-form')return;e.preventDefault();const f=e.target;
 try{const data={pollSeconds:Number(f.elements.pollSeconds.value),graceSeconds:Number(f.elements.graceSeconds.value),launchAtLogin:f.elements.launchAtLogin.checked,keepAwake:f.elements.keepAwake.checked,visibleProviders:f.elements.providerDisplay.value==='all'?['codex','antigravity']:[f.elements.providerDisplay.value]};const solid=f.elements.solid.checked;await call(window.quota.settings(data));localStorage.setItem('solid',solid);document.body.classList.toggle('solid',solid);render();toast('偏好设置已保存');}catch(err){toast(err.message);}
});
setInterval(()=>document.querySelectorAll('[data-countdown]').forEach(el=>{el.textContent=countdown(el.dataset.countdown);}),10000);
window.quota.onState(applyState);call(window.quota.state()).then(applyState).catch(e=>toast(e.message));
