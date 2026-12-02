const {test}=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os');
const path=require('node:path');
const fs=require('node:fs');
const {Store,Engine,quotaGate}=require('../src/engine.cjs');
const {normalizeCodex}=require('../src/codex.cjs');
const {normalizeAntigravity,parseStreamResult}=require('../src/antigravity.cjs');
const group=(short,week,reset=200000)=>({id:'codex',windows:[{id:'primary',remaining:short,resetsAt:new Date(reset).toISOString(),durationMinutes:300},{id:'secondary',remaining:week,resetsAt:new Date(reset*2).toISOString(),durationMinutes:10080}]});
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quota-prism-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const store=new Store(path.join(dir,'state.json'));let current=group(60,80);let now=100000,sends=0;
 const provider={usage:async()=>[current],resume:async()=>{sends++;return {turn:{id:'turn-1'}};}};
 const engine=new Engine(store,{codex:provider},()=>{},()=>now);
 const add=()=>engine.addJob({provider:'codex',groupId:'codex',threadId:'thread-one',title:'Test project',message:'继续'});
 return {engine,store,add,set:g=>current=g,time:n=>now=n,sent:()=>sends};
}
test('available quota alone never sends a continuation',async t=>{const s=setup(t);s.add();await s.engine.refresh();assert.equal(s.sent(),0);assert.equal(s.store.data.jobs[0].status,'armed');});
test('short reset cannot resume while weekly quota is exhausted',async t=>{
 const s=setup(t);s.add();s.set(group(0,0));await s.engine.refresh();s.time(500000);s.set(group(100,0));await s.engine.refresh();assert.equal(s.sent(),0);assert.equal(s.store.data.jobs[0].status,'waiting');
});
test('waits for live recovery and grace, then sends exactly once across polls',async t=>{
 const s=setup(t);s.add();s.set(group(0,80));await s.engine.refresh();s.time(220000);s.set(group(100,80));await s.engine.refresh();assert.equal(s.sent(),0);s.time(231000);await s.engine.refresh();assert.equal(s.sent(),1);await s.engine.refresh();assert.equal(s.sent(),1);
});
test('elapsed reset time alone does not infer available quota',async t=>{const s=setup(t);s.add();s.set(group(0,60));await s.engine.refresh();s.time(900000);await s.engine.refresh();assert.equal(s.sent(),0);});
test('a failed live refresh blocks sending using stale data',async t=>{const s=setup(t);s.add();s.set(group(0,60));await s.engine.refresh();s.time(900000);s.engine.providers.codex.usage=async()=>{throw new Error('offline');};await s.engine.refresh();assert.equal(s.sent(),0);assert.equal(s.engine.snapshots.codex.status,'error');});
test('unknown windows block dispatch',()=>{assert.equal(quotaGate({windows:[{remaining:null}]},0).kind,'unknown');assert.equal(quotaGate(null,0).kind,'unknown');});
test('paused jobs do not run',async t=>{const s=setup(t);const j=s.add();s.set(group(0,90));await s.engine.refresh();await s.engine.toggle(j.id,false);s.time(900000);s.set(group(100,90));await s.engine.refresh();assert.equal(s.sent(),0);});
test('restarting after dispatch never duplicates a potentially sent message',async t=>{const s=setup(t);const j=s.add();j.status='dispatching';s.store.save();const recovered=new Store(s.store.file);assert.equal(recovered.data.jobs[0].status,'attention');assert.equal(recovered.data.jobs[0].enabled,false);});
test('ambiguous delivery failure requires attention rather than retry',async t=>{const s=setup(t);const j=s.add();s.engine.providers.codex.resume=async()=>{throw new Error('timeout after send');};s.set(group(0,90));await s.engine.refresh();s.time(900000);s.set(group(100,90));await s.engine.refresh();assert.equal(j.status,'attention');assert.equal(j.enabled,false);});
test('one-shot completes and recurring returns to armed state',async t=>{const s=setup(t);const j=s.add();j.status='running';s.engine.finish(j.id,{type:'completed'});assert.equal(j.status,'completed');assert.equal(j.enabled,false);j.enabled=true;j.repeat=true;j.status='running';s.engine.finish(j.id,{type:'completed'});assert.equal(j.status,'armed');assert.equal(j.sawExhaustion,false);});
test('normalizes actual Codex multi-bucket shape',()=>{const r=normalizeCodex({rateLimitsByLimitId:{codex:{limitId:'codex',primary:{usedPercent:6,windowDurationMins:300,resetsAt:1796218000},secondary:{usedPercent:1,windowDurationMins:10080,resetsAt:1796218000}}}});assert.equal(r[0].windows[0].remaining,94);assert.equal(r[0].windows[1].name,'周额度');});
test('normalizes actual Antigravity grouped fractions and unset reset timestamps',()=>{const r=normalizeAntigravity({status:'SUCCESS',command:{data:{groups:[{name:'Gemini Models',buckets:[{id:'gemini-5h',window:'5h',remaining_fraction:.78,reset_time:'1970-01-01T00:00:00Z'},{id:'gemini-weekly',window:'weekly',remaining_fraction:.85,reset_time:'2026-12-08T07:08:19Z'}]}]}}});assert.equal(r[0].id,'gemini');assert.equal(r[0].windows[0].remaining,78);assert.equal(r[0].windows[0].resetsAt,null);assert.equal(r[0].windows[1].durationMinutes,10080);});
test('duplicate enabled target rejected',t=>{const s=setup(t);s.add();assert.throws(()=>s.add(),/已有启用/);});
test('reads the documented Antigravity stream envelope',()=>{
 assert.equal(parseStreamResult({event:'init',init:{cwd:'/tmp'}}),null);
 assert.equal(parseStreamResult({event:'result',result:{status:'SUCCESS',response:'Done'}}).type,'completed');
 assert.deepEqual(parseStreamResult({event:'result',result:{status:'PERMISSION_DENIED',error:'Approval required'}}),{type:'error',message:'Approval required'});
});
test('recurring quota error requires a new live depletion observation',async t=>{
 const s=setup(t);const j=s.add();j.repeat=true;j.status='running';j.sawExhaustion=true;
 s.engine.finish(j.id,{type:'error',message:'Usage limit reached',quotaBlocked:true});
 assert.equal(j.status,'armed');assert.equal(j.sawExhaustion,false);
 await s.engine.refresh();assert.equal(s.sent(),0);
 s.set(group(0,60));await s.engine.refresh();s.time(900000);s.set(group(100,60));await s.engine.refresh();assert.equal(s.sent(),1);
});
