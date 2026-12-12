'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../../hooks/scripts/lib/state');
const { makeProject, makeEnv, runScript, assertNoDecision } = require('../helpers');

test('turn-start opens the turn in the state and prints nothing, exit 0', () => {
  const root = makeProject({ config: { level: 'full' }, repo: true });
  const env = makeEnv();
  const result = runScript('turn-start', { cwd: root, session_id: 's1' }, { cwd: root, env });
  assert.deepEqual(result, { status: 0, stdout: '', stderr: '' });
  const stateDir = state.resolveStateDir(root, env).dir;
  assert.equal(state.readTurn(stateDir, 's1').isOpen, true);
});

test('turn-start is silent with exit 0 on unreadable input and on a crash', () => {
  const cwd = makeProject({ config: { level: 'full' } });
  for (const input of ['', 'not json', 'null', '42', { cwd: 42, session_id: 's1' }]) {
    assertNoDecision(runScript('turn-start', input, { cwd }), JSON.stringify(input));
  }
});
