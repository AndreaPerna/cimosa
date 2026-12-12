'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makeProject, makeEnv, runScript, seedBaseSha, assertNoDecision } = require('../helpers');

test('stop blocks on stdout when a check fails on a changed diff, exit 0', () => {
  const root = makeProject({ config: { level: 'full', commands: { lint: 'node -e "process.exit(1)"' } }, repo: true });
  const env = makeEnv();
  seedBaseSha(root, env);
  fs.appendFileSync(path.join(root, 'a.txt'), 'edit\n');
  const result = runScript('stop', { cwd: root, session_id: 's1' }, { cwd: root, env });
  assert.equal(result.status, 0);
  const output = JSON.parse(result.stdout);
  assert.equal(output.decision, 'block');
  assert.match(output.reason, /^The lint command failed/);
});

test('stop is silent with exit 0 when the level is not full', () => {
  const root = makeProject({ config: { level: 'lite' }, repo: true });
  assert.deepEqual(runScript('stop', { cwd: root, session_id: 's1' }, { cwd: root }), { status: 0, stdout: '', stderr: '' });
});

test('stop is silent with exit 0 on unreadable input and on a crash', () => {
  const cwd = makeProject({ config: { level: 'full' }, repo: true });
  const env = makeEnv();
  seedBaseSha(cwd, env);
  for (const input of ['', 'not json', 'null', '42', { cwd: 42, session_id: 's1' }]) {
    assertNoDecision(runScript('stop', input, { cwd, env }), JSON.stringify(input));
  }
});
