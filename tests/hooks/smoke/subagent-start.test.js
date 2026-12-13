'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { run } = require('../../../hooks/scripts/subagent-start');
const { makeProject, makeEnv, runScript, assertNoDecision, SILENT_INPUTS } = require('../helpers');

const root = makeProject({ config: { level: 'full' }, repo: true });
fs.appendFileSync(path.join(root, 'a.txt'), 'edit\n');
const env = makeEnv();
const reviewer = { agent_type: 'cimosa:reviewer-correctness' };

test('subagent-start injects the diff of a reviewer as additional context, exit 0', () => {
  const result = runScript('subagent-start', { cwd: root, agent_id: 'a1', ...reviewer }, { cwd: root, env });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const { hookSpecificOutput } = JSON.parse(result.stdout);
  assert.equal(hookSpecificOutput.hookEventName, 'SubagentStart');
  assert.match(hookSpecificOutput.additionalContext, /^Diff hash: /);
  assert.ok(state.readAgentHash(state.resolveStateDir(root, env).dir, 'a1'));
});

test('subagent-start is silent with exit 0 on unreadable input and another agent', () => {
  for (const input of [...SILENT_INPUTS, { cwd: root, agent_id: 'a2', agent_type: 'cimosa:needle' }]) {
    assertNoDecision(runScript('subagent-start', input, { cwd: root, env }), JSON.stringify(input));
  }
});

test('subagent-start swallows a crash of its body: exit 0, no output, no agent recorded', () => {
  const crash = { cwd: 42, agent_id: 'a3', ...reviewer };
  assert.throws(() => run(crash, { cwd: root, env }));
  assertNoDecision(runScript('subagent-start', crash, { cwd: root, env }), 'crash');
  assert.equal(state.readAgentHash(state.resolveStateDir(root, env).dir, 'a3'), null);
});
