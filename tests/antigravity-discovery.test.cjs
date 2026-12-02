const {test}=require('node:test');
const assert=require('node:assert/strict');
const {discoverAgy}=require('../src/antigravity.cjs');
const options={platform:'darwin',home:'/Users/test',env:{},exists:p=>p==='/Users/test/.gemini/bin/agy'};
test('Finder launch discovers the Antigravity companion without PATH',()=>{
 assert.equal(discoverAgy(undefined,options),'/Users/test/.gemini/bin/agy');
});
test('an explicit executable overrides the desktop companion',()=>{
 assert.equal(discoverAgy('/custom/agy',{...options,exists:p=>['/custom/agy','/Users/test/.gemini/bin/agy'].includes(p)}),'/custom/agy');
 assert.equal(discoverAgy(undefined,{...options,env:{QUOTA_AGY_PATH:'/custom/agy'},exists:p=>['/custom/agy','/Users/test/.gemini/bin/agy'].includes(p)}),'/custom/agy');
});
test('absent companion falls back to installed CLI locations or PATH',()=>{
 assert.equal(discoverAgy(undefined,{...options,exists:p=>p==='/opt/homebrew/bin/agy'}),'/opt/homebrew/bin/agy');
 assert.equal(discoverAgy(undefined,{...options,exists:()=>false}),'agy');
});
