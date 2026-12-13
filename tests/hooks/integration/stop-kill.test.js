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

// The deadline of runCommand is fixed when it is called and also covers the start of the stub, so a slow start is retried with a longer deadline
// instead of failing: the pid file says whether the stub was up before the kill.
const DEADLINES_MS = [1500, 4000, 10000];

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test('KL-01 a command that passes its deadline is reported as timed out and its whole process tree is killed', async () => {
  let pidFile;
  for (const deadlineMs of DEADLINES_MS) {
    const directory = makeTempDir();
    pidFile = path.join(directory, 'grandchild.pid');
    const result = await runCommand(`"${process.execPath}" "${stubPath}" "${pidFile}"`, { cwd: directory, deadlineAt: Date.now() + deadlineMs });
    assert.deepEqual([result.status, result.timedOut], [null, true]);
    if (fs.existsSync(pidFile)) break;
  }
  assert.ok(fs.existsSync(pidFile), 'the stub never started before the deadline, so the kill of its tree cannot be checked');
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
