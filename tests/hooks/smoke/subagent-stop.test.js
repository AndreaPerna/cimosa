'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { recordVerdict } = require('../../../hooks/scripts/lib/verdicts');
const { makeProject, makeEnv, runScript, assertNoDecision } = require('../helpers');

const root = makeProject({ config: { level: 'full' }, repo: true });
fs.appendFileSync(path.join(root, 'a.txt'), 'edit\n');
const env = makeEnv();
const agent = { cwd: root, agent_id: 'a1', agent_type: 'cimosa:reviewer-correctness' };
runScript('subagent-start', agent, { cwd: root, env });
const stateDir = state.resolveStateDir(root, env).dir;
const { hash } = state.getReviewSnapshot(root, stateDir, []);

test('subagent-stop records the verdict of the final message and prints nothing, exit 0', () => {
  const result = runScript('subagent-stop', { ...agent, last_assistant_message: 'ok\nCIMOSA-VERDICT: PASS' }, { cwd: root, env });
  assert.deepEqual(result, { status: 0, stdout: '', stderr: '' });
  assert.deepEqual(state.readVerdict(stateDir, hash, agent.agent_type), { verdict: 'PASS', agentId: 'a1' });
});

test('subagent-stop is silent with exit 0 on unreadable input', () => {
  for (const input of ['', 'not json', 'null', '42']) assertNoDecision(runScript('subagent-stop', input, { cwd: root, env }), JSON.stringify(input));
});

test('subagent-stop swallows a crash of its body: exit 0, no output, the recorded verdict is unchanged', () => {
  const crash = { ...agent, cwd: 42, last_assistant_message: 'CIMOSA-VERDICT: FAIL' };
  assert.throws(() => recordVerdict(crash, crash.last_assistant_message));
  assertNoDecision(runScript('subagent-stop', crash, { cwd: root, env }), 'crash');
  assert.equal(state.readVerdict(stateDir, hash, agent.agent_type).verdict, 'PASS');
});
