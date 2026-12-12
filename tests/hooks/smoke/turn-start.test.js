'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../../hooks/scripts/lib/state');
const { run } = require('../../../hooks/scripts/turn-start');
const { makeProject, makeEnv, runScript, assertNoDecision } = require('../helpers');

const root = makeProject({ config: { level: 'full' }, repo: true });
const env = makeEnv();
const stateDir = state.resolveStateDir(root, env).dir;

test('turn-start opens the turn in the state and prints nothing, exit 0', () => {
  const result = runScript('turn-start', { cwd: root, session_id: 's1' }, { cwd: root, env });
  assert.deepEqual(result, { status: 0, stdout: '', stderr: '' });
  assert.equal(state.readTurn(stateDir, 's1').isOpen, true);
});

test('turn-start is silent with exit 0 on unreadable input', () => {
  for (const input of ['', 'not json', 'null', '42']) assertNoDecision(runScript('turn-start', input, { cwd: root, env }), JSON.stringify(input));
});

test('turn-start swallows a crash of its body: exit 0, no output, no turn opened', () => {
  const crash = { cwd: 42, session_id: 's2' };
  assert.throws(() => run(crash, { cwd: root, env }));
  assertNoDecision(runScript('turn-start', crash, { cwd: root, env }), 'crash');
  assert.equal(state.readTurn(stateDir, 's2'), null);
});
