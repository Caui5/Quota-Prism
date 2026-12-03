const assert = require('node:assert/strict');
const {execFile} = require('node:child_process');
const path = require('node:path');
const {promisify} = require('node:util');

const run = promisify(execFile);
const reader = process.argv[2] || path.join(__dirname, '../artifacts/windows-tools/quota-reader.exe');

async function main() {
  // This fixture attempts the same kind of nested launch as a CLI startup hook.
  // If it succeeds it only sets an exit code. The CLI itself must still be usable.
  const fixture = `
    const child = require('node:child_process').spawnSync(process.execPath, ['-e', 'process.exit(7)']);
    if (child.error) {
      process.stdout.write(JSON.stringify(process.argv.slice(1)));
      process.stderr.write('fixture stderr');
    } else {
      process.exitCode = 9;
    }
  `;
  const args = ['含空格 and spaces', 'quoted "text"', 'C:\\folder with space\\', ''];
  const output = await run(reader, [process.execPath, '-e', fixture, '--', ...args], {
    windowsHide: true,
    timeout: 5000,
  });
  assert.deepEqual(JSON.parse(output.stdout), args, 'CLI must run with its original arguments');
  assert.equal(output.stderr, 'fixture stderr', 'CLI stderr must remain available for app messages');
  await assert.rejects(run(reader, [process.execPath, '-e', 'process.exit(7)'], {
    windowsHide: true,
    timeout: 5000,
  }), {code: 7});
  console.log('Quota reader blocks child launches and preserves CLI arguments, I/O and exit codes.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
