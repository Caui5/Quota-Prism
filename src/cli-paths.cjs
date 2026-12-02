const fs=require('node:fs');
const path=require('node:path');
// Resolve native executables directly. Windows npm .cmd shims require a shell;
// project messages must remain literal argv values, never shell commands.
function findNative(command,{env=process.env,exists=fs.existsSync}={}){
  const search=env.PATH||env.Path||env.path||'';
  return search.split(path.delimiter).filter(Boolean)
    .map(dir=>path.join(dir.replace(/^"|"$/g,''),command))
    .find(file=>exists(file));
}
module.exports={findNative};
