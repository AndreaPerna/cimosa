'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { makeProject, runScript, assertNoDecision } = require('../helpers');

test('post-edit reports a failing formatter as a block on stdout, exit 0', () => {
  const root = makeProject({ config: { level: 'full', commands: { format: 'node -e "process.exit(1)" {file}' } } });
  const result = runScript('post-edit', { cwd: root, tool_name: 'Edit', tool_input: { file_path: path.join(root, 'a.js') } }, { cwd: root });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.equal(output.decision, 'block');
  assert.match(output.reason, /^The formatter failed/);
});

test('post-edit is silent when the formatter succeeds', () => {
  const root = makeProject({ config: { level: 'full', commands: { format: 'node -e "process.exit(0)" {file}' } } });
  const result = runScript('post-edit', { cwd: root, tool_name: 'Edit', tool_input: { file_path: path.join(root, 'a.js') } }, { cwd: root });
  assert.deepEqual(result, { status: 0, stdout: '', stderr: '' });
});

test('post-edit is silent with exit 0 on unreadable input and on a crash', () => {
  const cwd = makeProject({ config: { level: 'full' } });
  for (const input of ['', 'not json', 'null', '42', { cwd: 42, tool_input: { file_path: 'a.js' } }]) {
    assertNoDecision(runScript('post-edit', input, { cwd }), JSON.stringify(input));
  }
});
