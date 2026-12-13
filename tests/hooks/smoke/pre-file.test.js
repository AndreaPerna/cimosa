'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makeProject, makeEnv, runScript } = require('../helpers');

const cwd = makeProject({ config: { level: 'lite' } });

test('pre-file denies a sensitive file on stdout with exit 0', () => {
  const result = runScript('pre-file', { cwd, tool_name: 'Read', tool_input: { file_path: path.join(cwd, '.env') } }, { cwd });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const { hookSpecificOutput } = JSON.parse(result.stdout);
  assert.equal(hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(hookSpecificOutput.permissionDecision, 'deny');
});

test('pre-file started from a subfolder of the project finds the project root through git', () => {
  const root = makeProject({ config: { level: 'full' }, repo: true });
  const subfolder = path.join(root, 'sub');
  fs.mkdirSync(subfolder);
  // Claude settings ask in full only: the full config sits at the root, so only a found root asks (not the subfolder, which has no config).
  const result = runScript('pre-file', { cwd: subfolder, tool_name: 'Write', agent_type: 'cimosa:needle', tool_input: { file_path: path.join(root, '.claude', 'settings.json') } }, { cwd: subfolder });
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, 'ask');
});

// PF-07/08/09/23: the wrapper hands process.env to the check, so the plugin data directory is known to the real hook.
test('the real pre-file wrapper passes its environment: a write to the state directory is denied', () => {
  const env = makeEnv();
  const target = path.join(env.CLAUDE_PLUGIN_DATA, 'state', 'x', 'base-sha');
  const result = runScript('pre-file', { cwd, tool_name: 'Write', tool_input: { file_path: target } }, { cwd, env });
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, 'deny');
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
