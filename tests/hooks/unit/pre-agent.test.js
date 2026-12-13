'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { run } = require('../../../hooks/scripts/pre-agent');

const context = { cwd: process.cwd(), env: {} };
const toolInput = { description: 'fix', prompt: 'do it', subagent_type: 'cimosa:needle', run_in_background: true };

test('PA-01 the main session gets run_in_background false and keeps every other field, with no permission decision', () => {
  assert.deepEqual(run({ tool_name: 'Agent', tool_input: toolInput }, context), { hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { ...toolInput, run_in_background: false } } });
});

test('PA-02 a call without run_in_background also gets false', () => {
  const { run_in_background: _omitted, ...withoutFlag } = toolInput;
  assert.equal(run({ tool_name: 'Agent', tool_input: withoutFlag }, context).hookSpecificOutput.updatedInput.run_in_background, false);
});

test('PA-03 a subagent call is left unchanged', () => {
  assert.equal(run({ tool_name: 'Agent', agent_type: 'cimosa:needle', tool_input: toolInput }, context), null);
});
