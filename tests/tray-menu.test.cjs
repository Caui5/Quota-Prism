const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildTrayMenu}=require('../src/tray-menu.cjs');
const noop=()=>{};
const actions={open:noop,refresh:noop,quit:noop};
const windows=(short,week)=>[{durationMinutes:10080,remaining:week},{durationMinutes:300,remaining:short}];
function snapshot(groups,status='connected'){return {status,groups,updatedAt:'2026-12-02T09:00:00Z'};}
function labels(state){return buildTrayMenu(state,actions).filter(row=>row.label).map(row=>row.label);}
test('shows real short and weekly percentages for all model groups',()=>{
  const state={providers:{codex:snapshot([{id:'codex',windows:windows(87,98)}]),antigravity:snapshot([{name:'Gemini Models',windows:windows(76.3,84.8)},{name:'Claude and GPT models',windows:windows(100,100)}])}};
  const text=labels(state).join('\n');
  assert.match(text,/5 小时剩余 87% · 周剩余 98%/);
  assert.match(text,/Gemini Models · 5 小时剩余 76\.3% · 周剩余 84\.8%/);
  assert.match(text,/Claude and GPT models · 5 小时剩余 100% · 周剩余 100%/);
});
test('refresh failure labels retained quotas as last-known values',()=>{
  const text=labels({providers:{codex:snapshot([{windows:windows(0,35)}],'error')}}).join('\n');
  assert.match(text,/读取失败 · 上次数据/);assert.match(text,/5 小时剩余 0% · 周剩余 35%/);
  assert.doesNotMatch(text,/Codex · 已连接/);
});
test('unknown, exhausted and tiny positive values remain distinct',()=>{
  const text=labels({providers:{codex:snapshot([{windows:[{durationMinutes:300,remaining:0},{durationMinutes:10080,remaining:NaN},{name:'附加额度',remaining:.01}]}])}}).join('\n');
  assert.match(text,/5 小时剩余 0%/);assert.match(text,/周剩余 —/);assert.match(text,/<0\.1%/);assert.doesNotMatch(text,/NaN|null/);
});
test('initial data is unknown and refresh action is disabled while syncing',()=>{
  assert.match(labels({providers:{}}).join('\n'),/等待读取额度/);
  const menu=buildTrayMenu({providers:{},polling:true},actions);
  assert.match(menu.map(row=>row.label).join('\n'),/正在读取额度…/);
  assert.equal(menu.find(row=>row.label==='正在刷新额度…').enabled,false);
});
test('escapes native menu mnemonics and supports multiple Codex buckets',()=>{
  const text=labels({providers:{codex:snapshot([{name:'A&B\nModels',windows:windows(75,50)},{name:'Extra',windows:[]}])}}).join('\n');
  assert.match(text,/A&&B Models/);assert.match(text,/Extra · 暂无额度数据/);
});
test('menu actions and task count are preserved',()=>{
  let calls=0;const menu=buildTrayMenu({providers:{},jobs:[{enabled:true},{enabled:false}]},{open:()=>calls++,refresh:()=>calls++,quit:()=>calls++});
  assert.ok(menu.find(row=>row.label==='1 个自动继续任务监控中'));
  for(const name of ['打开 Quota Prism','立即刷新额度','退出并停止监控'])menu.find(row=>row.label===name).click();
  assert.equal(calls,3);
});
