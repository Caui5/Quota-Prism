const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {discoverCodex}=require('../src/codex.cjs');
const {discoverAgy}=require('../src/antigravity.cjs');
const base={platform:'win32',home:'C:/Users/Test User',env:{},readdir:()=>[]};
test('Windows discovers Codex npm native binaries for x64 and arm64',()=>{
  for(const [arch,triple] of [['x64','x86_64'],['arm64','aarch64']]){
    const expected=path.join('C:/Users/Test User/AppData/Roaming',`npm/node_modules/@openai/codex/node_modules/@openai/codex-win32-${arch}/vendor/${triple}-pc-windows-msvc/bin/codex.exe`);
    assert.equal(discoverCodex(undefined,{...base,arch,env:{APPDATA:'C:/Users/Test User/AppData/Roaming'},exists:p=>p===expected}),expected);
  }
});
test('Windows resolves a native CLI from PATH without using a cmd shim',()=>{
  // The lookup reads the host PATH format. Build the fixture with the host's
  // separator so the Windows discovery branch can also be tested on macOS.
  const cliDirectory=path.resolve('Program Files','Codex','resources');
  const firstDirectory=path.resolve('Program Files','Other CLI');
  const expected=path.join(cliDirectory,'codex.exe');
  const shim=path.join(firstDirectory,'codex.cmd');
  const env={PATH:[firstDirectory,`"${cliDirectory}"`].join(path.delimiter)};
  assert.equal(discoverCodex(undefined,{...base,env,exists:p=>p===shim||p===expected}),expected);
  assert.equal(discoverCodex(undefined,{...base,exists:()=>false}),'codex.exe');
});
test('Windows discovers Antigravity companion under the user home despite redirected LOCALAPPDATA',()=>{
  for(const relative of ['.gemini/bin/agy.exe','AppData/Local/agy/bin/agy.exe']){
    const expected=path.join(base.home,relative);
    assert.equal(discoverAgy(undefined,{...base,env:{LOCALAPPDATA:'C:/isolated'},exists:p=>p===expected}),expected);
  }
});
test('Windows explicit CLI paths with spaces take precedence',()=>{
  const expected='C:/Custom Tools/cli.exe';
  for(const discover of [discoverCodex,discoverAgy])assert.equal(discover(expected,{...base,exists:()=>true}),expected);
});
