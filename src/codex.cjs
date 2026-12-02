const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');

function discoverCodex(override,{platform=process.platform,arch=process.arch,env=process.env,home=require('node:os').homedir(),exists=fs.existsSync,readdir=fs.readdirSync}={}) {
  const p=platform==='darwin'?path.posix:path;
  const candidates = [override, env.QUOTA_CODEX_PATH];
  if(platform === 'darwin')candidates.push(p.join(home,'.local/bin/codex'),'/opt/homebrew/bin/codex','/usr/local/bin/codex','/Applications/Codex.app/Contents/Resources/codex');
  if(platform === 'win32') {
    const cpu=arch==='arm64'?'arm64':'x64',triple=cpu==='arm64'?'aarch64':'x86_64';
    if(env.APPDATA)candidates.push(path.join(env.APPDATA,`npm/node_modules/@openai/codex/node_modules/@openai/codex-win32-${cpu}/vendor/${triple}-pc-windows-msvc/bin/codex.exe`));
    candidates.push(require('./cli-paths.cjs').findNative('codex.exe',{env,exists}));
    candidates.push(path.join(home,'.local/bin/codex.exe'));
    try {
      const root=path.join(env.LOCALAPPDATA||path.join(home,'AppData/Local'),'Microsoft/WindowsApps');
      const apps=readdir(root).filter(n=>n.toLowerCase().includes('codex'));
      for(const a of apps) candidates.push(path.join(root,a,'codex.exe'));
    } catch {}
  }
  return candidates.find(p=>p && exists(p)) || (platform==='win32'?'codex.exe':'codex');
}

class CodexClient extends EventEmitter {
  constructor(binary) { super(); this.binary=discoverCodex(binary); this.pending=new Map(); this.sequence=0; this.child=null; this.starting=null; }
  async start() {
    if(this.starting) return this.starting;
    this.starting=this._start().catch(e=>{this.starting=null; throw e;});
    return this.starting;
  }
  async _start() {
    const child=this.child=spawn(this.binary,['app-server','--stdio'],{windowsHide:true,stdio:['pipe','pipe','pipe']});
    let buffer='';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',data=>{
      buffer+=data;
      let n;
      while((n=buffer.indexOf('\n'))>=0){
        const line=buffer.slice(0,n); buffer=buffer.slice(n+1);
        let msg; try { msg=JSON.parse(line); } catch {continue;}
        if(msg.id != null && this.pending.has(msg.id)){
          const {resolve,reject,timer}=this.pending.get(msg.id); clearTimeout(timer); this.pending.delete(msg.id);
          msg.error ? reject(new Error(msg.error.message || 'Codex 请求失败')) : resolve(msg.result);
        } else if(msg.method && msg.id != null) {
          // Never silently approve tool execution on behalf of the account owner.
          const result=msg.method.includes('requestApproval') ? {decision:'decline'} : undefined;
          child.stdin.write(JSON.stringify(result ? {id:msg.id,result} : {id:msg.id,error:{code:-32601,message:'Interactive action required in Codex'}})+'\n');
          this.emit('approval',msg);
        } else if(msg.method) this.emit('notification',msg);
      }
    });
    // Drain stderr without storing account-related logs.
    child.stderr.on('data',()=>{});
    const fail=e=>{
      for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(e);}
      this.pending.clear(); if(this.child===child){this.child=null;this.starting=null;}
      this.emit('disconnected',e.message);
    };
    child.on('error',fail); child.on('exit',()=>fail(new Error('Codex 连接已关闭')));
    await this.request('initialize',{clientInfo:{name:'quota_glass',title:'Quota Prism',version:'1.0.0'},capabilities:{experimentalApi:true}});
    child.stdin.write(JSON.stringify({method:'initialized'})+'\n');
  }
  request(method,params={},timeout=25000){
    return new Promise((resolve,reject)=>{
      if(!this.child || this.child.killed) return reject(new Error('Codex 尚未连接'));
      const id=++this.sequence;
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error(`Codex 请求超时：${method}`));},timeout);
      this.pending.set(id,{resolve,reject,timer});
      this.child.stdin.write(JSON.stringify({id,method,params})+'\n',e=>{if(e){clearTimeout(timer);this.pending.delete(id);reject(e);}});
    });
  }
  async usage(){await this.start();return this.request('account/rateLimits/read');}
  async threads(){await this.start();return this.request('thread/list',{limit:100,sortKey:'updated_at',archived:false,modelProviders:[],sourceKinds:['cli','vscode','appServer','exec']});}
  async readThread(id){await this.start();return this.request('thread/read',{threadId:id,includeTurns:true});}
  async resume(id,message){
    await this.start();
    const {thread}=await this.readThread(id);
    if(thread.status?.type==='active' || thread.turns?.some(t=>t.status==='inProgress')) throw new Error('目标会话正在运行，稍后重试');
    await this.request('thread/resume',{threadId:id});
    return this.request('turn/start',{threadId:id,input:[{type:'text',text:message,text_elements:[]}]});
  }
  close(){this.child?.kill();this.starting=null;}
}

function normalizeCodex(result){
  const buckets=Object.values(result.rateLimitsByLimitId||{});
  if(!buckets.length && result.rateLimits) buckets.push(result.rateLimits);
  return buckets.map((b,i)=>({id:b.limitId||`codex-${i}`,name:b.limitName||b.limitId||'Codex',plan:b.planType,
    windows:[b.primary,b.secondary].filter(Boolean).map((w,j)=>({
      id:j===0?'primary':'secondary',name:w.windowDurationMins>=10000?'周额度':w.windowDurationMins===300?'5 小时额度':`${w.windowDurationMins||'?'} 分钟额度`,
      remaining:typeof w.usedPercent==='number'?Math.max(0,Math.min(100,100-w.usedPercent)):null,
      resetsAt:typeof w.resetsAt==='number'?new Date(w.resetsAt*1000).toISOString():null,durationMinutes:w.windowDurationMins
    }))}));
}
module.exports={CodexClient,discoverCodex,normalizeCodex};
