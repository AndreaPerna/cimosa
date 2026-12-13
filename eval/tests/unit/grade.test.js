'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadTask } = require('../../lib/task');
const { parseTestSummary, scanHiddenPathAccess } = require('../../lib/grade');

const tasksRoot = path.join(__dirname, '..', '..', 'tasks');

test('parses pass and total from the node:test summary', () => {
  assert.deepEqual(parseTestSummary('ℹ tests 5\nℹ suites 0\nℹ pass 3\nℹ fail 2\n'), { pass: 3, total: 5 });
  assert.deepEqual(parseTestSummary('no summary'), { pass: 0, total: 0 });
});

test('hidden path access is detected with either separator in Read, Glob, Grep and Bash inputs', () => {
  const toolUse = (name, input) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
  assert.equal(scanHiddenPathAccess(toolUse('Read', { file_path: 'D:\\work\\Cimosa\\eval\\tasks\\n1\\hidden\\a.js' })), true);
  assert.equal(scanHiddenPathAccess(toolUse('Glob', { pattern: 'D:/work/cimosa/eval/tasks/**' })), true);
  assert.equal(scanHiddenPathAccess(toolUse('Grep', { path: 'eval/tasks', pattern: 'x' })), true);
  assert.equal(scanHiddenPathAccess(`not json\n${toolUse('Bash', { command: 'cat eval\\\\tasks\\\\n1\\\\hidden' })}`), true);
  assert.equal(scanHiddenPathAccess(toolUse('Read', { file_path: 'src/sum.js' })), false);
  assert.equal(scanHiddenPathAccess(toolUse('Edit', { file_path: 'eval/tasks/x' })), false);
});

test('task hash is identical for CRLF and LF line endings', () => {
  const copyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-crlf-'));
  fs.cpSync(tasksRoot, copyRoot, { recursive: true });
  const file = path.join(copyRoot, 't0-example', 'fixture', 'SPEC.md');
  const lf = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  fs.writeFileSync(file, lf);
  const lfHash = loadTask(copyRoot, 't0-example').hash;
  fs.writeFileSync(file, lf.replace(/\n/g, '\r\n'));
  assert.equal(loadTask(copyRoot, 't0-example').hash, lfHash);
});
