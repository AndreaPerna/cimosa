'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeProject, runScript } = require('../helpers');

const cwd = makeProject({ config: { level: 'lite' } });

test('pre-bash denies a dangerous command on stdout with exit 0', () => {
  const result = runScript('pre-bash', { cwd, tool_name: 'Bash', tool_input: { command: 'rm -rf /' } }, { cwd });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const { hookSpecificOutput } = JSON.parse(result.stdout);
  assert.equal(hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(typeof hookSpecificOutput.permissionDecisionReason, 'string');
});

test('pre-bash is silent with exit 0 for an allowed command', () => {
  const result = runScript('pre-bash', { cwd, tool_name: 'Bash', tool_input: { command: 'echo hi' } }, { cwd });
  assert.deepEqual(result, { status: 0, stdout: '', stderr: '' });
});

test('pre-bash blocks the call (exit 2, empty stdout) when its input cannot be read', () => {
  for (const input of ['', 'not json', 'null', '42']) {
    const result = runScript('pre-bash', input, { cwd });
    assert.equal(result.status, 2, input);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /cimosa security hook failed/);
  }
});

test('pre-bash blocks the call (exit 2) when the check throws', () => {
  const result = runScript('pre-bash', { cwd: 42, tool_name: 'Bash', tool_input: { command: 'rm -rf x' } }, { cwd });
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /cimosa security hook failed/);
});
