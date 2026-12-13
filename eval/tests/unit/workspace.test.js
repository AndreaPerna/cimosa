'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { loadTask } = require('../../lib/task');
const { createWorkspace, DEFAULT_WORK_ROOT } = require('../../lib/workspace');

const repoRoot = path.join(__dirname, '..', '..', '..');
const task = loadTask(path.join(repoRoot, 'eval', 'tasks'), 't0-example');

test('work root defaults under the temp dir and is refused inside the repository', () => {
  assert.ok(DEFAULT_WORK_ROOT.startsWith(os.tmpdir()));
  const insideRepository = path.join(repoRoot, 'eval', 'results', 'work');
  assert.throws(() => createWorkspace({ task, config: 'none', campaignId: 'c', runId: 'r', workRoot: insideRepository }), /outside the repository/);
});
