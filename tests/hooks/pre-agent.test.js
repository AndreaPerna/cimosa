'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const scriptPath = path.join(__dirname, '..', '..', 'hooks', 'scripts', 'pre-agent.js');

function runAgentHook(payload) {
  const result = spawnSync('node', [scriptPath], { input: JSON.stringify(payload), encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  return result.stdout ? JSON.parse(result.stdout) : null;
}

const toolInput = { description: 'fix', prompt: 'do it', subagent_type: 'cimosa:needle', run_in_background: true };

test('the main session gets run_in_background false and keeps every other field, with no permission decision', () => {
  const output = runAgentHook({ tool_name: 'Agent', tool_input: toolInput });
  assert.deepEqual(output, { hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { ...toolInput, run_in_background: false } } });
});

test('a call without run_in_background also gets false', () => {
  const { run_in_background: _omitted, ...withoutFlag } = toolInput;
  const output = runAgentHook({ tool_name: 'Agent', tool_input: withoutFlag });
  assert.equal(output.hookSpecificOutput.updatedInput.run_in_background, false);
});

test('a subagent call is left unchanged', () => {
  assert.equal(runAgentHook({ tool_name: 'Agent', agent_type: 'cimosa:needle', tool_input: toolInput }), null);
});
