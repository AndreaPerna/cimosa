'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { run } = require('../../../hooks/scripts/post-edit');
const { makeProject, makeEnv, runScript, assertNoDecision } = require('../helpers');

const failing = makeProject({ config: { level: 'full', commands: { format: 'node -e "process.exit(1)" {file}' } } });
const env = makeEnv();
const edit = (root) => ({ cwd: root, tool_name: 'Edit', tool_input: { file_path: path.join(root, 'a.js') } });

test('post-edit reports a failing formatter as a block on stdout, exit 0', () => {
  const result = runScript('post-edit', edit(failing), { cwd: failing, env });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.equal(output.decision, 'block');
  assert.match(output.reason, /^The formatter failed/);
});

test('post-edit is silent when the formatter succeeds', () => {
  const root = makeProject({ config: { level: 'full', commands: { format: 'node -e "process.exit(0)" {file}' } } });
  assert.deepEqual(runScript('post-edit', edit(root), { cwd: root, env }), { status: 0, stdout: '', stderr: '' });
});

test('post-edit is silent with exit 0 on unreadable input', () => {
  for (const input of ['', 'not json', 'null', '42']) assertNoDecision(runScript('post-edit', input, { cwd: failing, env }), JSON.stringify(input));
});

// The same input as the failing formatter case would block: silence here comes from the swallowed crash.
test('post-edit swallows a crash of its body: exit 0 and no block where a normal run blocks', async () => {
  const crash = { ...edit(failing), cwd: 42 };
  await assert.rejects(run(crash, { cwd: failing, env }));
  assertNoDecision(runScript('post-edit', crash, { cwd: failing, env }), 'crash');
});
