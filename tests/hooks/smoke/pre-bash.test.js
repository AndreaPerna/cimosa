'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makeTempDir, makeEnv, makeProject, runScript } = require('../helpers');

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

test('IO-07 with CIMOSA_EVAL_TELEMETRY set, a real pre-bash run appends its decision as one JSON line and leaves stdout as without it', () => {
  const telemetryPath = path.join(makeTempDir(), 't.jsonl');
  const input = { cwd, tool_name: 'Bash', tool_input: { command: 'rm -rf /' } };
  const plain = runScript('pre-bash', input, { cwd });
  const result = runScript('pre-bash', input, { cwd, env: makeEnv({ CIMOSA_EVAL_TELEMETRY: telemetryPath }) });
  assert.deepEqual(result, plain);
  const lines = fs.readFileSync(telemetryPath, 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line));
  assert.equal(lines.length, 1);
  assert.equal(lines[0].script, 'pre-bash.js');
  assert.equal(lines[0].hookEventName, 'PreToolUse');
  assert.equal(lines[0].decision, 'deny');
  assert.equal(lines[0].reason, JSON.parse(plain.stdout).hookSpecificOutput.permissionDecisionReason.slice(0, 300));
  assert.ok(!Number.isNaN(Date.parse(lines[0].ts)));
});

// PB-16: the wrapper hands process.env to the check, so a command naming the data directory by its path is denied.
test('the real pre-bash wrapper passes its environment: a command on the plugin data directory is denied', () => {
  const env = makeEnv();
  const result = runScript('pre-bash', { cwd, tool_name: 'Bash', tool_input: { command: `cat ${path.join(env.CLAUDE_PLUGIN_DATA, 'x')}` } }, { cwd, env });
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, 'deny');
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
