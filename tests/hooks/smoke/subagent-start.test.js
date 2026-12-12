'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makeProject, makeEnv, runScript, assertNoDecision } = require('../helpers');

test('subagent-start injects the diff of a reviewer as additional context, exit 0', () => {
  const root = makeProject({ config: { level: 'full' }, repo: true });
  fs.appendFileSync(path.join(root, 'a.txt'), 'edit\n');
  const input = { cwd: root, agent_id: 'a1', agent_type: 'cimosa:reviewer-correctness' };
  const result = runScript('subagent-start', input, { cwd: root, env: makeEnv() });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const { hookSpecificOutput } = JSON.parse(result.stdout);
  assert.equal(hookSpecificOutput.hookEventName, 'SubagentStart');
  assert.match(hookSpecificOutput.additionalContext, /^Diff hash: /);
});

test('subagent-start is silent with exit 0 on unreadable input, another agent and a crash', () => {
  const cwd = makeProject({ config: { level: 'full' }, repo: true });
  const reviewer = { agent_id: 'a1', agent_type: 'cimosa:reviewer-correctness' };
  for (const input of ['', 'not json', 'null', '42', { cwd, agent_id: 'a1', agent_type: 'cimosa:needle' }, { cwd: 42, ...reviewer }]) {
    assertNoDecision(runScript('subagent-start', input, { cwd }), JSON.stringify(input));
  }
});
