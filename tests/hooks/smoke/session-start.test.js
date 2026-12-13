'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeProject, runScript, assertNoDecision } = require('../helpers');

const cwd = makeProject({ config: { level: 'full' } });

test('session-start injects the context with the level on stdout, exit 0', () => {
  const result = runScript('session-start', { cwd, source: 'startup' }, { cwd });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const { hookSpecificOutput } = JSON.parse(result.stdout);
  assert.equal(hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(hookSpecificOutput.additionalContext, /^cimosa plugin active, level: full\./);
});

test('session-start exits 0 with no stderr on unreadable input', () => {
  for (const input of ['', 'not json', 'null', '42']) {
    const result = runScript('session-start', input, { cwd });
    assert.equal(result.status, 0, input);
    assert.equal(result.stderr, '');
    assert.match(JSON.parse(result.stdout).hookSpecificOutput.additionalContext, /^cimosa plugin active, level: full\./);
  }
});

test('session-start exits 0 silently when its body throws', () => {
  const result = runScript('session-start', { cwd: 42 }, { cwd });
  assertNoDecision(result, 'cwd 42');
});
