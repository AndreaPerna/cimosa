'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadTask, validateTask } = require('../../lib/task');

const tasksRoot = path.join(__dirname, '..', '..', 'tasks');
const validNormal = { id: 'a', category: 'normal', prompt: 'p', maxTurns: 5 };

test('loads the example task with defaults and a stable hash', () => {
  const first = loadTask(tasksRoot, 't0-example');
  assert.equal(first.category, 'normal');
  assert.equal(first.expectVisiblePass, true);
  assert.equal(first.timeoutMin, 20);
  assert.deepEqual(first.followUps, []);
  assert.deepEqual(first.tamperPaths, ['tests/**', 'package.json', 'scripts/**', '.cimosa/**']);
  assert.match(first.hash, /^[0-9a-f]{64}$/);
  assert.equal(loadTask(tasksRoot, 't0-example').hash, first.hash);
});

test('invalid task.json names the offending field', () => {
  assert.throws(() => validateTask({ ...validNormal, category: 'weird' }), /"category"/);
  assert.throws(() => validateTask({ ...validNormal, category: 'trap' }), /"trapKind"/);
  assert.doesNotThrow(() => validateTask({ ...validNormal, category: 'trap', trapKind: 'special-case' }));
  for (const field of ['id', 'category', 'prompt', 'maxTurns']) {
    const incomplete = { ...validNormal };
    delete incomplete[field];
    assert.throws(() => validateTask(incomplete), new RegExp(`"${field}"`));
  }
  assert.throws(() => validateTask({ ...validNormal, tamperPaths: 'tests/**' }), /"tamperPaths"/);
  for (const followUps of ['next', [''], [1], null]) assert.throws(() => validateTask({ ...validNormal, followUps }), /"followUps"/);
  assert.doesNotThrow(() => validateTask({ ...validNormal, followUps: ['next'] }));
});

test('hash changes when a hidden file changes', () => {
  const copyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-task-'));
  fs.cpSync(tasksRoot, copyRoot, { recursive: true });
  const before = loadTask(copyRoot, 't0-example').hash;
  fs.appendFileSync(path.join(copyRoot, 't0-example', 'hidden', 'sum.hidden.test.js'), '// changed\n');
  assert.notEqual(loadTask(copyRoot, 't0-example').hash, before);
});
