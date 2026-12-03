const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

if (process.platform === 'win32') {
  const root = path.resolve(__dirname, '..');
  const compiler = path.join(process.env.SystemRoot || 'C:\\Windows',
    'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const source = path.join(root, 'native', 'windows', 'QuotaReader.cs');
  const target = path.join(root, 'artifacts', 'windows-tools', 'quota-reader.exe');
  fs.mkdirSync(path.dirname(target), { recursive: true });

  const result = spawnSync(compiler, [
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+',
    '/warnaserror+', `/out:${target}`, source
  ], { stdio: 'inherit', windowsHide: true });

  if (result.error) {
    console.error('Could not run the Windows .NET Framework C# compiler:', result.error.message);
  }
  process.exitCode = result.status ?? 1;
}
