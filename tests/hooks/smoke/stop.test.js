'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { run } = require('../../../hooks/scripts/stop');
const { makeProject, makeEnv, runScript, seedBaseSha, assertNoDecision } = require('../helpers');

const root = makeProject({ config: { level: 'full', commands: { lint: 'node -e "process.exit(1)"' } }, repo: true });
const env = makeEnv();
seedBaseSha(root, env);
fs.appendFileSync(path.join(root, 'a.txt'), 'edit\n');

test('stop blocks on stdout when a check fails on a changed diff, exit 0', () => {
  const result = runScript('stop', { cwd: root, session_id: 's1' }, { cwd: root, env });
  assert.equal(result.status, 0);
  const output = JSON.parse(result.stdout);
  assert.equal(output.decision, 'block');
  assert.match(output.reason, /^The lint command failed/);
});

const lite = makeProject({ config: { level: 'lite' }, repo: true });

test('stop is silent with exit 0 when the level is not full', () => {
  assert.deepEqual(runScript('stop', { cwd: lite, session_id: 's1' }, { cwd: lite }), { status: 0, stdout: '', stderr: '' });
});

test('stop is silent with exit 0 on unreadable input', () => {
  for (const input of ['', 'not json', 'null', '42']) assertNoDecision(runScript('stop', input, { cwd: lite, env }), JSON.stringify(input));
});

// The same project and diff as the first test would block: silence here comes from the swallowed crash.
test('stop swallows a crash of its body: exit 0 and no block where a normal run blocks', async () => {
  const crash = { cwd: 42, session_id: 's1' };
  await assert.rejects(run(crash, { cwd: root, env }));
  assertNoDecision(runScript('stop', crash, { cwd: root, env }), 'crash');
});
