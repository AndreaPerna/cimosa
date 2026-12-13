'use strict';
// Campaign runs with a stubbed run function: real git for the harness state and the real (fake) CLI for its version.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runCampaign } = require('../../lib/campaign');
const { main } = require('../../run');
const { buildCampaignSandbox: buildSandbox, writeResult, baseOptions, MODEL, TASK_IDS } = require('../helpers');

test('dry run prints the matrix and the number of runs without calling the model or writing anything', async () => {
  const sandbox = buildSandbox();
  const logFile = path.join(sandbox.root, 'fake.log');
  process.env.FAKE_CLAUDE_LOG = logFile;
  const lines = [];
  try {
    const summary = await main(['--dry-run', '--configs', 'none', '--reps', '2', '--tasks', TASK_IDS.join(','), '--model', MODEL], { ...sandbox, log: (line) => lines.push(line) });
    assert.equal(summary.jobs.length, 4);
    assert.equal('estimatedCostUsd' in summary, false);
  } finally {
    delete process.env.FAKE_CLAUDE_LOG;
  }
  assert.deepEqual(fs.readFileSync(logFile, 'utf8').trim().split('\n'), ['version']);
  assert.ok(lines.some((line) => /4 runs to execute/.test(line)));
  assert.equal(lines.some((line) => /usd|estimated cost/i.test(line)), false);
  assert.ok(lines.some((line) => line.includes('n1-duration-parse__none__r1')));
  assert.equal(fs.existsSync(sandbox.resultsRoot), false);
  assert.equal(fs.existsSync(sandbox.workRoot), false);
});

test('dry run honours --max-runs and warns when the user CLAUDE.md exists', async () => {
  const sandbox = buildSandbox();
  fs.mkdirSync(sandbox.claudeConfigDirectory, { recursive: true });
  fs.writeFileSync(path.join(sandbox.claudeConfigDirectory, 'CLAUDE.md'), 'x');
  const summary = await runCampaign(baseOptions(sandbox, { dryRun: true, maxRuns: 3 }));
  assert.equal(summary.jobs.length, 3);
  assert.match(summary.preflight.warnings[0], /CLAUDE\.md exists/);
});

test('the campaign records the total tokens of all runs and prints them at the end', async () => {
  const sandbox = buildSandbox();
  const lines = [];
  const { campaign } = await runCampaign(baseOptions(sandbox, { runOneImpl: async (options) => writeResult(options, 'completed', 10) }));
  assert.equal(campaign.totalTokens, 40);
  assert.equal('spentUsd' in campaign, false);
  const summary = await main(['--configs', 'none', '--reps', '1', '--tasks', TASK_IDS[0], '--model', MODEL], { ...buildSandbox(), log: (line) => lines.push(line), runOneImpl: async (options) => writeResult(options, 'completed', 7) });
  assert.ok(lines.some((line) => /7 tokens in total/.test(line)), lines.join('\n'));
  assert.equal(summary.campaign.totalTokens, 7);
});

test('--max-runs stops new starts and the in-flight count never exceeds the concurrency', async () => {
  const sandbox = buildSandbox();
  let active = 0;
  let maxActive = 0;
  const runOneImpl = async (options) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, 10));
    active -= 1;
    return writeResult(options, 'completed', 0);
  };
  const { campaign } = await runCampaign(baseOptions(sandbox, { runOneImpl, maxRuns: 3, concurrency: 2 }));
  assert.equal(campaign.runsStarted, 3);
  assert.equal(campaign.outcome, 'max_runs_reached');
  assert.equal(maxActive, 2);
});
