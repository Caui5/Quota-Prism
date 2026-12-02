const {randomUUID}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {displayProviders}=require('./preferences.cjs');

class Store {
  constructor(file){
    this.file=file;
    this.data={version:1,settings:{pollSeconds:60,graceSeconds:30,launchAtLogin:false,keepAwake:false,visibleProviders:['codex','antigravity']},jobs:[],logs:[],history:[]};
    try{const saved=JSON.parse(fs.readFileSync(file,'utf8'));this.data={...this.data,...saved,settings:{...this.data.settings,...saved.settings}};}catch{}
    this.data.settings.visibleProviders=displayProviders(this.data.settings);
    for(const job of this.data.jobs){
      if(['dispatching','running'].includes(job.status)){job.status='attention';job.enabled=false;job.detail='上次运行中程序退出。请检查原会话，确认后重新启用，避免重复发送。';}
    }
  }
  save(){fs.mkdirSync(path.dirname(this.file),{recursive:true});const temp=this.file+'.tmp';fs.writeFileSync(temp,JSON.stringify(this.data,null,2),{mode:0o600});fs.renameSync(temp,this.file);}
  log(message,level='info',jobId=null){this.data.logs.unshift({id:randomUUID(),at:new Date().toISOString(),message,level,jobId});this.data.logs=this.data.logs.slice(0,250);this.save();}
}
function quotaGate(group,now,graceSeconds=30){
  if(!group?.windows?.length)return {kind:'unknown',detail:'等待有效的额度数据'};
  if(group.windows.some(w=>typeof w.remaining!=='number'||!Number.isFinite(w.remaining)))return {kind:'unknown',detail:'额度数据不完整，继续等待'};
  const blocked=group.windows.filter(w=>w.remaining<=0);
  if(blocked.length){
    const times=blocked.map(w=>Date.parse(w.resetsAt)).filter(Number.isFinite);
    return {kind:'blocked',detail:blocked.some(w=>w.durationMinutes>=10000)?'周额度已用完，等待周额度恢复':'短时额度已用完，等待重置',
      resetAt:times.length===blocked.length?Math.max(...times)+graceSeconds*1000:null};
  }
  return {kind:'available',detail:'额度可用'};
}
class Engine {
  constructor(store,providers,onChange=()=>{},now=Date.now){this.store=store;this.providers=providers;this.onChange=onChange;this.now=now;this.snapshots={};this.busy=false;this.stopped=false;this.inFlight=new Set();}
  get state(){return {...this.store.data,providers:this.snapshots,polling:this.busy,now:this.now()};}
  monitoredProviders(){
    const shown=displayProviders(this.store.data.settings);
    return Object.entries(this.providers).filter(([id])=>shown.includes(id)||this.store.data.jobs.some(job=>job.enabled&&job.provider===id));
  }
  async refresh(){
    if(this.busy||this.stopped)return;
    this.busy=true;this.onChange();
    const targets=this.monitoredProviders();
    await Promise.all(targets.map(async([id,client])=>{
      try{
        const groups=await client.usage();
        this.snapshots[id]={id,status:'connected',groups,updatedAt:new Date(this.now()).toISOString(),error:null};
        this.store.data.history.push({provider:id,at:this.now(),groups:groups.map(g=>({id:g.id,windows:g.windows.map(w=>({id:w.id,remaining:w.remaining}))}))});
        this.store.data.history=this.store.data.history.slice(-600);
      }catch(e){
        this.snapshots[id]={...this.snapshots[id],id,status:'error',error:e.message};
      }
    }));
    this.busy=false;
    if(!this.stopped)await this.evaluate();
    this.store.save();this.onChange();
    if(targets.map(([id])=>id).join()!==this.monitoredProviders().map(([id])=>id).join())await this.refresh();
  }
  async evaluate(){
    for(const job of this.store.data.jobs){
      if(this.stopped||!job.enabled||!['armed','waiting','cooldown'].includes(job.status)||this.inFlight.has(job.id))continue;
      const snapshot=this.snapshots[job.provider];
      if(snapshot?.status!=='connected'||this.now()-Date.parse(snapshot.updatedAt)>120000){job.detail='连接未就绪，暂停发送并继续尝试读取额度';continue;}
      const group=snapshot.groups.find(g=>g.id===job.groupId);
      const gate=quotaGate(group,this.now(),this.store.data.settings.graceSeconds);
      if(gate.kind==='unknown'){job.detail=gate.detail;continue;}
      if(gate.kind==='blocked'){
        job.status='waiting';job.sawExhaustion=true;job.exhaustedAt||=this.now();
        job.resumeAfter=gate.resetAt;job.detail=gate.detail;continue;
      }
      if(!job.sawExhaustion){job.status='armed';job.detail='监控中，检测到额度用完后才会等待重置';continue;}
      if(job.resumeAfter&&this.now()<job.resumeAfter){job.detail='额度已恢复，等待重置后的缓冲时间';continue;}
      if(group.windows.some(w=>w.remaining<job.minRemaining)){job.detail=`额度已回升，等待剩余达到 ${job.minRemaining}%`;continue;}
      if(this.now()-(job.lastAttemptAt||0)<60000)continue;
      // Persist before crossing the send boundary. A crash becomes "attention",
      // never an automatic retry that might duplicate a project turn.
      job.status='dispatching';job.detail='正在检查并恢复指定会话';job.lastAttemptAt=this.now();
      this.store.save();this.onChange();this.inFlight.add(job.id);
      try{
        const result=await this.providers[job.provider].resume(job.threadId,job.message,job.cwd,event=>this.finish(job.id,event));
        job.lastSentAt=this.now();job.runId=result?.turn?.id||null;
        // The CLI can finish before spawn returns; do not overwrite a completion.
        if(job.status==='dispatching'){job.status='running';job.detail=result?.pendingAck?'已启动继续命令，等待项目执行':'已发送继续，项目正在执行';}
        this.store.log(`${result?.pendingAck?'已提交':'已发送'}「${job.title}」的继续消息：${job.message.slice(0,100)}`,'success',job.id);
      }catch(e){
        // Delivery may have succeeded even when its acknowledgement was lost.
        // Require the user to inspect rather than blindly resend.
        job.status='attention';job.enabled=false;job.detail=`无法确认发送结果，请检查原会话：${e.message}`;
        this.store.log(job.detail,'error',job.id);
      }finally{this.inFlight.delete(job.id);this.store.save();this.onChange();}
    }
  }
  finish(id,event){
    const job=this.store.data.jobs.find(j=>j.id===id);if(!job)return;
    if(event.type==='completed'){
      if(job.repeat&&job.enabled){job.status='armed';job.sawExhaustion=false;job.exhaustedAt=null;job.resumeAfter=null;job.detail='本次执行结束，继续监控下一次额度耗尽';}
      else {job.status='completed';job.enabled=false;job.detail='本次自动继续已完成';}
      this.store.log(`「${job.title}」本次执行完成`,'success',id);
    }else if(job.repeat&&job.enabled&&event.quotaBlocked){
      job.status='armed';job.sawExhaustion=false;job.exhaustedAt=null;job.resumeAfter=null;
      job.detail='项目遇到额度限制，等待服务确认耗尽并恢复';this.store.log(job.detail,'info',id);
    }else {job.status='attention';job.enabled=false;job.detail=event.message||'请在原应用查看运行状态';this.store.log(job.detail,'warning',id);}
    this.store.save();this.onChange();
  }
  addJob(input){
    if(!this.providers[input.provider])throw new Error('请选择有效的服务');
    if(!input.threadId||typeof input.threadId!=='string'||input.threadId.length>180)throw new Error('请选择要继续的项目会话');
    if(!input.message?.trim()||input.message.length>4000)throw new Error('继续消息不能为空，最多 4000 字');
    if(!input.groupId||typeof input.groupId!=='string')throw new Error('请选择额度分组');
    if(this.store.data.jobs.some(j=>j.enabled&&j.provider===input.provider&&j.threadId===input.threadId))throw new Error('此会话已有启用中的任务');
    const job={id:randomUUID(),provider:input.provider,groupId:input.groupId,threadId:input.threadId,title:(input.title||input.threadId).slice(0,160),
      message:input.message.trim(),cwd:input.cwd||'',minRemaining:Math.max(1,Math.min(100,Number(input.minRemaining)||1)),repeat:!!input.repeat,
      enabled:true,status:'armed',detail:'监控额度，耗尽后等待恢复',createdAt:this.now(),sawExhaustion:false};
    this.store.data.jobs.unshift(job);this.store.log(`已启用「${job.title}」的自动继续`,'info',job.id);this.onChange();return job;
  }
  async toggle(id,enabled){
    const job=this.store.data.jobs.find(j=>j.id===id);if(!job)throw new Error('任务不存在');
    if(job.status==='dispatching')throw new Error('正在发送，请等待发送结果后操作');
    if(job.status==='running'&&!enabled)await this.stopJob(job);
    job.enabled=!!enabled;
    job.status=enabled?'armed':'paused';job.sawExhaustion=false;job.exhaustedAt=null;job.resumeAfter=null;
    job.detail=enabled?'已重新启用，等待下一次额度耗尽':'自动继续已暂停';
    this.store.log(`「${job.title}」${enabled?'已启用':'已暂停'}`,'info',id);this.onChange();
  }
  async stopJob(job){
    if(job.provider==='codex'&&job.runId)await this.providers.codex.request('turn/interrupt',{threadId:job.threadId,turnId:job.runId});
    else if(job.provider==='antigravity')this.providers.antigravity.stop(job.threadId);
  }
  async remove(id){
    const job=this.store.data.jobs.find(j=>j.id===id);if(!job)return;
    if(job.status==='dispatching')throw new Error('正在发送，请等待发送结果');
    if(job.status==='running')await this.stopJob(job);
    this.store.data.jobs=this.store.data.jobs.filter(j=>j.id!==id);this.store.save();this.onChange();
  }
}
module.exports={Store,Engine,quotaGate};
