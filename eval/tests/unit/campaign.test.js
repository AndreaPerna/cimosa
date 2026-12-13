'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runPool } = require('../../lib/pool');
const { runCampaign, buildRunMatrix, isFullModelId, listDefaultTaskIds } = require('../../lib/campaign');
const { parseArguments } = require('../../run');

test('the pool never exceeds the concurrency and starts jobs in order', async () => {
  let active = 0;
  let maxActive = 0;
  const started = [];
  const summary = await runPool({
    jobs: [1, 2, 3, 4, 5, 6], concurrency: 2, shouldStart: () => ({ ok: true }),
    execute: async (job) => {
      started.push(job);
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active -= 1;
    },
  });
  assert.equal(maxActive, 2);
  assert.deepEqual(started, [1, 2, 3, 4, 5, 6]);
  assert.equal(summary.stoppedReason, null);
});

test('the run matrix is interleaved by repetition and its work ids are short and unique', () => {
  const jobs = buildRunMatrix({ taskIds: ['a', 'b'], configs: ['lite', 'full'], reps: 2 });
  assert.deepEqual(jobs.map((job) => job.runId), [
    'a__lite__r1', 'a__full__r1', 'b__lite__r1', 'b__full__r1', 'a__lite__r2', 'a__full__r2', 'b__lite__r2', 'b__full__r2',
  ]);
  assert.equal(new Set(jobs.map((job) => job.workRunId)).size, jobs.length);
});

test('the example and the complex tasks run only when named', () => {
  const taskIds = listDefaultTaskIds(path.join(__dirname, '..', '..', 'tasks'));
  assert.ok(taskIds.includes('n1-duration-parse') && taskIds.includes('x1-contradictory-rounding'));
  assert.deepEqual(taskIds.filter((taskId) => /^[ct]/.test(taskId)), []);
});

test('only full model IDs are accepted', () => {
  assert.equal(isFullModelId('sonnet'), false);
  assert.equal(isFullModelId('claude-sonnet-5-5'), true);
});

// A short model and mixed configs fail in validateOptions, before the campaign reads git or starts the CLI.
test('a short model and mixed configs are rejected before any run, and nothing is written', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-campaign-unit-'));
  const options = {
    model: 'claude-haiku-4-5-20251001', configs: ['none'], reps: 2, taskIds: ['n1-duration-parse', 'n2-lru-cache'],
    workRoot: path.join(root, 'work'), resultsRoot: path.join(root, 'results'), claudeConfigDirectory: path.join(root, 'claude-config'), homeDirectory: path.join(root, 'home'),
    claudeExecutable: process.execPath, runOneImpl: async () => assert.fail('no run may start'),
  };
  await assert.rejects(runCampaign({ ...options, model: 'sonnet' }), /full model ID/);
  await assert.rejects(runCampaign({ ...options, configs: ['none', 'full'] }), /separate campaign/);
  assert.equal(fs.existsSync(options.resultsRoot), false);
});

test('arguments are parsed into typed options', () => {
  assert.deepEqual(parseArguments(['--configs', 'lite,full', '--reps', '5', '--dry-run']), { configs: ['lite', 'full'], reps: 5, dryRun: true });
  assert.throws(() => parseArguments(['--nope']), /unknown/);
  for (const removed of ['--budget-usd', '--run-budget-usd', '--est-cost-per-run']) assert.throws(() => parseArguments([removed, '1']), /unknown/, removed);
});
