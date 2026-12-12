'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { makeProject, makeEnv, runScript, assertNoDecision } = require('../helpers');

test('subagent-stop records the verdict of the final message and prints nothing, exit 0', () => {
  const root = makeProject({ config: { level: 'full' }, repo: true });
  fs.appendFileSync(path.join(root, 'a.txt'), 'edit\n');
  const env = makeEnv();
  const agent = { cwd: root, agent_id: 'a1', agent_type: 'cimosa:reviewer-correctness' };
  runScript('subagent-start', agent, { cwd: root, env });
  const result = runScript('subagent-stop', { ...agent, last_assistant_message: 'ok\nCIMOSA-VERDICT: PASS' }, { cwd: root, env });
  assert.deepEqual(result, { status: 0, stdout: '', stderr: '' });
  const stateDir = state.resolveStateDir(root, env).dir;
  const { hash } = state.getReviewSnapshot(root, stateDir, []);
  assert.deepEqual(state.readVerdict(stateDir, hash, agent.agent_type), { verdict: 'PASS', agentId: 'a1' });
});

test('subagent-stop is silent with exit 0 on unreadable input and on a crash', () => {
  const cwd = makeProject({ config: { level: 'full' }, repo: true });
  const reviewer = { agent_id: 'a1', agent_type: 'cimosa:reviewer-correctness', last_assistant_message: 'CIMOSA-VERDICT: PASS' };
  for (const input of ['', 'not json', 'null', '42', { cwd: 42, ...reviewer }]) {
    assertNoDecision(runScript('subagent-stop', input, { cwd }), JSON.stringify(input));
  }
});
