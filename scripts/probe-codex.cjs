const {CodexClient,normalizeCodex}=require('../src/codex.cjs');
(async()=>{const c=new CodexClient();try{
  console.log('Usage:',JSON.stringify(normalizeCodex(await c.usage())));
  const t=await c.threads();console.log('Threads:',t.data?.length,'keys:',Object.keys(t.data?.[0]||{}));
}catch(e){console.error(e.message);process.exitCode=1;}finally{c.close();}})();
