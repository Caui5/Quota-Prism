import * as asar from '@electron/asar';
const path = process.env.LOCALAPPDATA + '/Programs/antigravity/resources/app.asar';
const files = asar.listPackage(path).map(f=>f.replace(/^[\\/]+/,''));
for (const f of files.filter(f => /package\.json$/.test(f) && !f.includes('node_modules'))) {
  const p = JSON.parse(asar.extractFile(path, f));
  console.log(f, JSON.stringify({name:p.name,version:p.version,main:p.main}));
}
const patterns = [/getUserStatus/ig,/quota/ig,/remainingFraction/ig,/resetTime/ig,/sendUserMessage/ig,/resumeConversation/ig,/GetUserStatus/g,/startCascade/ig,/sendCascade/ig,/usage/ig,/languageServer/ig,/csrf/ig,/listenPort/ig,/server_port/ig];
for (const f of files.filter(f => /\.(js|cjs|mjs)$/.test(f) && !f.includes('node_modules'))) {
  const s = asar.extractFile(path, f).toString();
  let matches=[];
  for(const p of patterns){ let m, n=0; while((m=p.exec(s))&&n++<2) matches.push(s.slice(Math.max(0,m.index-120),m.index+250)); }
  if(matches.length) console.log('\nFILE',f,'\n',matches.join('\n'));
}
