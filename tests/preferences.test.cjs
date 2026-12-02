const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {displayProviders,validateProviderSelection}=require('../src/preferences.cjs');
const {Store}=require('../src/engine.cjs');const {buildTrayMenu}=require('../src/tray-menu.cjs');
test('existing preferences default to both services and malformed saved choices recover',()=>{
 assert.deepEqual(displayProviders(),['codex','antigravity']);assert.deepEqual(displayProviders({visibleProviders:[]}),['codex','antigravity']);assert.deepEqual(displayProviders({visibleProviders:['other']}),['codex','antigravity']);
});
test('all three display modes normalize and invalid submissions are rejected',()=>{
 for(const ids of [['codex'],['antigravity'],['codex','antigravity']])assert.deepEqual(validateProviderSelection(ids),ids);
 assert.deepEqual(validateProviderSelection(['antigravity','codex','codex']),['codex','antigravity']);
 for(const invalid of [[],null,'codex',['unknown'],['codex','unknown']])assert.throws(()=>validateProviderSelection(invalid));
});
test('display selection persists without changing existing task enablement',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'prism-prefs-'));
 try{const file=path.join(dir,'state.json');const store=new Store(file);store.data.jobs=[{id:'existing',provider:'antigravity',enabled:true,status:'armed'}];store.data.settings.visibleProviders=['codex'];store.save();const restored=new Store(file);assert.deepEqual(restored.data.settings.visibleProviders,['codex']);assert.equal(restored.data.jobs[0].enabled,true);assert.equal(restored.data.jobs[0].status,'armed');}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('native menu quota rows follow the selected service in every display mode',()=>{
 const actions={open(){},refresh(){},quit(){}};
 for(const ids of [['codex'],['antigravity'],['codex','antigravity']]){
  const labels=buildTrayMenu({settings:{visibleProviders:ids},providers:{},jobs:[]},actions).map(r=>r.label||'').join('\n');
  assert.equal(labels.includes('Codex ·'),ids.includes('codex'));assert.equal(labels.includes('Antigravity ·'),ids.includes('antigravity'));
 }
});
const {Engine}=require('../src/engine.cjs');
function fakeStore(){return {data:{settings:{visibleProviders:['codex'],graceSeconds:0},jobs:[],history:[]},save(){}};}
test('unselected service is not polled unless it has an enabled task',async()=>{
 const calls={codex:0,antigravity:0};const store=fakeStore();
 const providers=Object.fromEntries(Object.keys(calls).map(id=>[id,{usage:async()=>{calls[id]++;return []}}]));
 const engine=new Engine(store,providers);await engine.refresh();assert.deepEqual(calls,{codex:1,antigravity:0});
 store.data.jobs=[{id:'keep-running',provider:'antigravity',enabled:true,status:'armed'}];await engine.refresh();assert.deepEqual(calls,{codex:2,antigravity:1});assert.equal(store.data.jobs[0].enabled,true);
});
test('switching selection during a refresh fetches the newly selected service',async()=>{
 const store=fakeStore();let release;let calls=0;const pending=new Promise(resolve=>release=resolve);
 const engine=new Engine(store,{codex:{usage:async()=>{await pending;return []}},antigravity:{usage:async()=>{calls++;return []}}});
 const refreshing=engine.refresh();store.data.settings.visibleProviders=['antigravity'];release();await refreshing;assert.equal(calls,1);assert.equal(engine.state.providers.antigravity.status,'connected');
});
