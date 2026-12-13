'use strict';
// lib/command-runner against real child processes: the deadline is an argument, so no hook, env var or config is involved.
// The child is a stub that never ends; the tests assert that it was killed and what is reported, never how long it took (R5).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runCommand } = require('../../../hooks/scripts/lib/command-runner');
const { makeTempDir } = require('../helpers');

const stubPath = path.join(makeTempDir(), 'hang.js');
fs.writeFileSync(stubPath, [
  "const fs = require('node:fs');",
  "const grandchild = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });",
  'fs.writeFileSync(process.argv[2], String(grandchild.pid));',
  'setInterval(() => {}, 1000);',
].join('\n'));

const STARTUP_AND_DEADLINE_MS = 4000;

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test('KL-01 a command that passes its deadline is reported as timed out and its whole process tree is killed', async () => {
  const directory = makeTempDir();
  const pidFile = path.join(directory, 'grandchild.pid');
  const result = await runCommand(`"${process.execPath}" "${stubPath}" "${pidFile}"`, { cwd: directory, deadlineAt: Date.now() + STARTUP_AND_DEADLINE_MS });
  assert.deepEqual([result.status, result.timedOut], [null, true]);
  // The deadline also has to cover the start of the stub on a loaded machine; without the file nothing says whether the tree was killed.
  assert.ok(fs.existsSync(pidFile), `the stub did not start within ${STARTUP_AND_DEADLINE_MS} ms, so the kill of its tree cannot be checked`);
  const grandchildPid = Number(fs.readFileSync(pidFile, 'utf8'));
  for (let attempt = 0; attempt < 30 && isProcessAlive(grandchildPid); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(isProcessAlive(grandchildPid), false, `the grandchild ${grandchildPid} is still running after the kill`);
});

test('KL-02 runCommand reports success, a failure status and an already expired deadline', async () => {
  const directory = makeTempDir();
  const deadlineAt = Date.now() + 30000;
  const ok = await runCommand('echo done', { cwd: directory, deadlineAt });
  assert.deepEqual([ok.status, ok.timedOut, ok.output.trim()], [0, false, 'done']);
  const failed = await runCommand('exit 3', { cwd: directory, deadlineAt });
  assert.deepEqual([failed.status, failed.timedOut], [3, false]);
  const expired = await runCommand('echo never', { cwd: directory, deadlineAt: Date.now() - 1 });
  assert.deepEqual([expired.status, expired.timedOut, expired.output], [null, true, '']);
});

test('KL-03 runCommand without a deadline waits for the command and does not report a timeout', async () => {
  const result = await runCommand(`"${process.execPath}" -e "setTimeout(() => console.log(1), 300)"`, { cwd: makeTempDir() });
  assert.deepEqual([result.status, result.timedOut, result.output.trim()], [0, false, '1']);
});
