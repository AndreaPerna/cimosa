'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeProject, runScript } = require('../helpers');

const cwd = makeProject();

test('pre-agent forces a foreground run for the main session', () => {
  const result = runScript('pre-agent', { cwd, tool_name: 'Agent', tool_input: { prompt: 'p', run_in_background: true } }, { cwd });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), {
    hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { prompt: 'p', run_in_background: false } },
  });
});

test('pre-agent is silent for a subagent caller', () => {
  const result = runScript('pre-agent', { cwd, agent_type: 'cimosa:needle', tool_name: 'Agent', tool_input: { prompt: 'p' } }, { cwd });
  assert.deepEqual(result, { status: 0, stdout: '', stderr: '' });
});

// The body cannot throw: unreadable input is read as {}, so the caller counts as the main session.
test('pre-agent exits 0 with no stderr on unreadable input', () => {
  for (const input of ['', 'not json', 'null', '42']) {
    const result = runScript('pre-agent', input, { cwd });
    assert.equal(result.status, 0, input);
    assert.equal(result.stderr, '');
    assert.equal(JSON.parse(result.stdout).hookSpecificOutput.updatedInput.run_in_background, false);
  }
});
