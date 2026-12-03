const {spawn,execFile}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {promisify}=require('node:util');
const run=promisify(execFile);
function discoverAgy(override,{platform=process.platform,home=os.homedir(),env=process.env,exists=fs.existsSync}={}){
  const candidates=[override,env.QUOTA_AGY_PATH];
  // Antigravity installs its companion executable here on macOS. Reuse the
  // existing desktop account through its supported /usage command.
  if(platform==='darwin')candidates.push(path.posix.join(home,'.gemini/bin/agy'),path.posix.join(home,'.local/bin/agy'),'/opt/homebrew/bin/agy','/usr/local/bin/agy');
  if(platform==='win32')candidates.push(path.join(home,'.gemini/bin/agy.exe'),path.join(home,'.local/bin/agy.exe'),env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,'agy/bin/agy.exe'),path.join(home,'AppData/Local/agy/bin/agy.exe'),require('./cli-paths.cjs').findNative('agy.exe',{env,exists}));
  return candidates.find(p=>p&&exists(p))||(platform==='win32'?'agy.exe':'agy');
}
function normalizeAntigravity(result){
  if(result.status && result.status!=='SUCCESS') throw new Error(result.response||'Antigravity 读取失败');
  const groups=result.command?.data?.groups;
  if(!Array.isArray(groups)) throw new Error('此版本的 Antigravity 未返回结构化额度，请升级 agy CLI');
  return groups.map((g,i)=>({id:g.buckets?.find(b=>b.window==='5h')?.id?.replace(/-5h$/,'')||`group-${i}`,name:g.name,
    windows:(g.buckets||[]).filter(b=>!b.disabled).map(b=>({id:b.id,name:b.window==='weekly'?'周额度':b.window==='5h'?'5 小时额度':b.name,
      remaining:typeof b.remaining_fraction==='number'?Math.max(0,Math.min(100,b.remaining_fraction*100)):null,
      resetsAt:Date.parse(b.reset_time)>86400000?new Date(b.reset_time).toISOString():null,durationMinutes:b.window==='weekly'?10080:b.window==='5h'?300:null
    }))}));
}
function parseStreamResult(msg){
  const result=msg.event==='result'?msg.result:msg.type==='result'?msg:null;
  if(!result)return null;
  const failed=!!result.is_error||(!!result.status&&result.status!=='SUCCESS');
  const text=typeof result.error==='string'?result.error:result.error?.message;
  const message=failed?(text||result.response||'Antigravity 执行失败，请查看原会话'):'项目执行完成';
  return {type:failed?'error':'completed',message};
}
class AntigravityClient {
  constructor(binary,{quotaReader}={}){
    this.binary=discoverAgy(binary);
    this.quotaReader=quotaReader;
    this.running=new Map();
    this.usageProcess=null;
  }
  async usage(){
    const args=['-p','/usage','--output-format','json','--print-timeout','25s'];
    const options={windowsHide:true,timeout:35000,maxBuffer:2*1024*1024};
    if(this.quotaReader){
      // CLI updates belong to an interactive Antigravity session.
      options.env={...process.env,AGY_CLI_DISABLE_AUTO_UPDATE:'true'};
    }
    let stdout;
    try{
      const request=this.quotaReader
        ?run(this.quotaReader,[this.binary,...args],options)
        :run(this.binary,args,options);
      this.usageProcess=request.child;
      request.child.stdin?.end();
      ({stdout}=await request);
    }
    catch(error){
      if(error.code==='ENOENT'&&this.quotaReader)throw new Error('Windows 额度查询组件缺失，请重新下载 Quota Prism');
      if(error.code==='ENOENT'||/quota-reader: CLI not found/i.test(error.stderr||''))throw new Error('未找到 Antigravity 配套命令，请打开并更新 Antigravity 桌面端，或通过 QUOTA_AGY_PATH 指定 agy 路径');
      // execFile errors contain raw stderr, including CLI authentication URLs.
      // Keep those account-related details out of the UI and saved state.
      if(/not logged|authentication|unauthenticated/i.test(error.stderr||''))throw new Error('Antigravity 尚未登录或登录已过期，请在原应用完成登录后刷新额度');
      if(error.killed)throw new Error('Antigravity 额度读取超时，请确认网络连接后重试');
      throw new Error('Antigravity 额度读取失败，请在原应用检查连接与登录状态后重试');
    }finally{
      this.usageProcess=null;
    }
    let raw;try{raw=JSON.parse(stdout.trim());}catch{throw new Error('Antigravity 返回了无法识别的额度数据');}
    return normalizeAntigravity(raw);
  }
  async threads(){
    const db=path.join(os.homedir(),'.gemini/antigravity/conversation_summaries.db');
    try {
      const {DatabaseSync}=require('node:sqlite');
      const connection=new DatabaseSync(db,{readOnly:true});
      try{
        const tables=connection.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
        for(const t of tables){
          if(!/^[a-zA-Z0-9_]+$/.test(t.name))continue;
          const columns=connection.prepare(`PRAGMA table_info("${t.name}")`).all().map(c=>c.name);
          const id=columns.find(c=>['conversation_id','cascade_id','id'].includes(c));
          if(!id)continue;
          const title=columns.find(c=>['title','name','summary'].includes(c));
          const cwd=columns.find(c=>['workspace_path','cwd','workspace_uri','workspace_uris'].includes(c));
          const status=columns.includes('not_fully_idle')?'not_fully_idle':null;
          const updated=columns.find(c=>['updated_at','last_modified_time','last_updated_time','last_modified'].includes(c));
          const rows=connection.prepare(`SELECT "${id}" as id${title?`, "${title}" as name`:''}${cwd?`, "${cwd}" as cwd`:''}${status?`, "${status}" as busy`:''} FROM "${t.name}"${updated?` ORDER BY "${updated}" DESC`:''} LIMIT 80`).all();
          if(rows.length)return rows.filter(r=>typeof r.id==='string'&&r.id.length>8).map(r=>{
            let workspace=r.cwd||'';
            if(cwd==='workspace_uris'){try{const uris=JSON.parse(workspace);workspace=Array.isArray(uris)?uris[0]||'':'';}catch{workspace='';}}
            if(workspace.startsWith('file:')){try{workspace=require('node:url').fileURLToPath(workspace);}catch{workspace='';}}
            return {id:r.id,name:typeof r.name==='string'?r.name.slice(0,160):r.id,cwd:workspace,status:status?(r.busy?'active':'idle'):'unknown'};
          });
        }
      }finally{connection.close();}
    }catch{}
    const root=path.join(os.homedir(),'.gemini/antigravity/brain');
    if(!fs.existsSync(root))return [];
    return fs.readdirSync(root,{withFileTypes:true}).filter(d=>d.isDirectory()&&/^[a-f0-9-]{36}$/i.test(d.name))
      .map(d=>({id:d.name,name:d.name,cwd:'',status:'unknown',time:fs.statSync(path.join(root,d.name)).mtimeMs}))
      .sort((a,b)=>b.time-a.time).slice(0,60);
  }
  async resume(id,message,cwd,onEvent){
    if(!/^[a-zA-Z0-9_-]{8,128}$/.test(id))throw new Error('无效的 Antigravity 会话 ID');
    if(this.running.has(id))throw new Error('该会话已在运行');
    const threads=await this.threads();
    const target=threads.find(t=>t.id===id);
    if(!target)throw new Error('未找到本机会话。请打开 Antigravity 并确认会话 ID');
    if(target.status==='active')throw new Error('目标会话正在运行，请在原应用完成当前轮次后重新启用');
    const child=spawn(this.binary,['--conversation',id,'-p',message,'--output-format','stream-json','--print-timeout','0s'],
      {cwd:cwd&&fs.existsSync(cwd)?cwd:os.homedir(),windowsHide:true,stdio:['ignore','pipe','pipe']});
    this.running.set(id,child);
    let buffer='',done=false;
    const finish=(type,message)=>{if(done)return;done=true;this.running.delete(id);onEvent?.({type,message,quotaBlocked:/usage.limit|rate.limit|quota.exceed|quota.*exhaust|额度|配额/i.test(message)});};
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',data=>{buffer+=data;let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);try{
      const msg=JSON.parse(line);
      const result=parseStreamResult(msg);
      if(result)finish(result.type,result.message);
    }catch{}}});
    child.stderr.on('data',()=>{});
    child.on('error',e=>finish('error',e.message));
    child.on('exit',code=>finish(code===0?'completed':'error',code===0?'项目执行完成':`Antigravity 已退出 (${code})，请到原应用检查权限或会话状态`));
    await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
    return {pid:child.pid,pendingAck:true};
  }
  stop(id){this.running.get(id)?.kill();this.running.delete(id);}
  close(){
    this.usageProcess?.kill();
    for(const p of this.running.values())p.kill();
    this.running.clear();
  }
}
module.exports={AntigravityClient,normalizeAntigravity,discoverAgy,parseStreamResult};
