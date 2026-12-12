'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { makeProject, runScript } = require('../helpers');

const cwd = makeProject({ config: { level: 'lite' } });

test('pre-file denies a sensitive file on stdout with exit 0', () => {
  const result = runScript('pre-file', { cwd, tool_name: 'Read', tool_input: { file_path: path.join(cwd, '.env') } }, { cwd });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const { hookSpecificOutput } = JSON.parse(result.stdout);
  assert.equal(hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(hookSpecificOutput.permissionDecision, 'deny');
});

test('pre-file is silent with exit 0 for an ordinary file', () => {
  const result = runScript('pre-file', { cwd, tool_name: 'Read', agent_type: 'cimosa:needle', tool_input: { file_path: path.join(cwd, 'src', 'index.js') } }, { cwd });
  assert.deepEqual(result, { status: 0, stdout: '', stderr: '' });
});

test('pre-file blocks the call (exit 2, empty stdout) when its input cannot be read', () => {
  for (const input of ['', 'not json', 'null', '42']) {
    const result = runScript('pre-file', input, { cwd });
    assert.equal(result.status, 2, input);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /cimosa security hook failed/);
  }
});

test('pre-file blocks the call (exit 2) when the check throws', () => {
  const result = runScript('pre-file', { cwd: 42, tool_name: 'Read', tool_input: { file_path: 'a.js' } }, { cwd });
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /cimosa security hook failed/);
});
