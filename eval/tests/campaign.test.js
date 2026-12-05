'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { runPool } = require('../lib/pool');
const { runCampaign, buildRunMatrix, computeRunSpendUsd, isFullModelId } = require('../lib/campaign');
const { pruneWorktrees, resolveWorktree } = require('../lib/worktree');
const { main, parseArguments } = require('../run');
const metrics = require('../lib/metrics');

const fixtures = path.join(__dirname, 'fixtures');
const fakeClaude = path.join(fixtures, 'fake-claude.js');
const MODEL = 'claude-haiku-4-5-20251001';
const TASK_IDS = ['n1-duration-parse', 'n2-lru-cache'];

function buildSandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'string-campaign-test-'));
  const homeDirectory = path.join(root, 'home');
  fs.mkdirSync(homeDirectory);
  fs.writeFileSync(path.join(homeDirectory, '.claude.json'), '{"account":"x"}');
  return {
    root, homeDirectory, claudeConfigDirectory: path.join(root, 'claude-config'), workRoot: path.join(root, 'work'), resultsRoot: path.join(root, 'results'),
    claudeExecutable: process.execPath, executableArgsPrefix: [fakeClaude, 'stream', path.join(fixtures, 'stream-none.jsonl'), '-'],
  };
}

function writeResult(options, status, costUsd) {
  const directory = path.join(options.resultsRoot, options.campaignId, 'runs', options.runId);
  fs.mkdirSync(directory, { recursive: true });
  const result = {
    runId: options.runId, config: options.config, outcome: { status }, quality: { solved: true },
    cost: { totalCostUsd: costUsd, estCostUsdFromTokens: null, totalTokens: 0 }, env: { modelsUsed: [] },
  };
  fs.writeFileSync(path.join(directory, 'result.json'), JSON.stringify(result));
  return result;
}

const baseOptions = (sandbox, overrides = {}) => ({ model: MODEL, configs: ['none'], reps: 2, taskIds: TASK_IDS, budgetUsd: 100, ...sandbox, ...overrides });
const listRunIds = (sandbox, campaignId) => fs.readdirSync(path.join(sandbox.resultsRoot, campaignId, 'runs')).sort();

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

test('only full model IDs are accepted and the spend is the larger of reported and estimated', () => {
  assert.equal(isFullModelId('sonnet'), false);
  assert.equal(isFullModelId('claude-sonnet-5-5'), true);
  assert.equal(computeRunSpendUsd({ cost: { totalCostUsd: 0.1, estCostUsdFromTokens: 0.4 } }), 0.4);
  assert.equal(computeRunSpendUsd({ cost: { totalCostUsd: 0.5, estCostUsdFromTokens: null } }), 0.5);
});

test('invalid options are rejected before any run', async () => {
  const sandbox = buildSandbox();
  const runOneImpl = async () => assert.fail('no run may start');
  const rejects = (overrides, pattern) => assert.rejects(runCampaign(baseOptions(sandbox, { runOneImpl, ...overrides })), pattern);
  await rejects({ model: 'sonnet' }, /full model ID/);
  await rejects({ budgetUsd: null }, /--budget-usd is required/);
  await rejects({ configs: ['none', 'full'] }, /separate campaign/);
  await rejects({ configs: ['full'], ref: 'no-such-ref' }, /no-such-ref|Command failed/);
  assert.equal(fs.existsSync(sandbox.resultsRoot), false);
});

test('dry run prints the matrix and the cost estimate without calling the model or writing anything', async () => {
  const sandbox = buildSandbox();
  const logFile = path.join(sandbox.root, 'fake.log');
  process.env.FAKE_CLAUDE_LOG = logFile;
  const lines = [];
  try {
    const summary = await main(['--dry-run', '--configs', 'none', '--reps', '2', '--tasks', TASK_IDS.join(','), '--model', MODEL, '--est-cost-per-run', '0.25'], { ...sandbox, log: (line) => lines.push(line) });
    assert.equal(summary.jobs.length, 4);
    assert.equal(summary.estimatedCostUsd, 1);
  } finally {
    delete process.env.FAKE_CLAUDE_LOG;
  }
  assert.deepEqual(fs.readFileSync(logFile, 'utf8').trim().split('\n'), ['version']);
  assert.ok(lines.some((line) => /estimated cost: 1\.00 USD/.test(line)));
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

test('the budget stops new starts when spent plus the estimate would exceed it, and is recorded', async () => {
  const sandbox = buildSandbox();
  const started = [];
  const runOneImpl = async (options) => { started.push(options.runId); return writeResult(options, 'completed', 1); };
  const { campaign } = await runCampaign(baseOptions(sandbox, { runOneImpl, budgetUsd: 2.5, estCostPerRun: 1 }));
  assert.equal(started.length, 2);
  assert.equal(campaign.outcome, 'budget_abort');
  assert.equal(campaign.spentUsd, 2);
  assert.equal(JSON.parse(fs.readFileSync(path.join(sandbox.resultsRoot, campaign.campaignId, 'campaign.json'), 'utf8')).outcome, 'budget_abort');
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

test('resume skips completed runs, retries infra_error and discards incomplete runs with their residuals', async () => {
  const sandbox = buildSandbox();
  const runOneImpl = async (options) => writeResult(options, options.runId === 'n1-duration-parse__none__r1' ? 'infra_error' : 'completed', 0);
  const first = await runCampaign(baseOptions(sandbox, { runOneImpl, reps: 1 }));
  const runsDirectory = path.join(sandbox.resultsRoot, first.campaignId, 'runs');
  assert.equal(first.results.length, 2);

  const incompleteRun = path.join(runsDirectory, 'n2-lru-cache__none__r1');
  fs.rmSync(path.join(incompleteRun, 'result.json'));
  const workDirectory = path.join(sandbox.workRoot, first.campaign.shortId, 't1n1', 'work');
  const residuals = path.join(sandbox.claudeConfigDirectory, 'projects', metrics.encodeProjectDirectoryName(workDirectory));
  fs.mkdirSync(residuals, { recursive: true });
  fs.writeFileSync(path.join(residuals, 'session.jsonl'), '{}');
  fs.mkdirSync(path.join(sandbox.workRoot, first.campaign.shortId, 't1n1'), { recursive: true });

  const rerun = [];
  const resumed = await runCampaign(baseOptions(sandbox, {
    resume: first.campaignId, reps: 1, runOneImpl: async (options) => { rerun.push(options.runId); return writeResult(options, 'completed', 0); },
  }));
  assert.deepEqual(rerun.sort(), ['n1-duration-parse__none__r1', 'n2-lru-cache__none__r1']);
  assert.equal(fs.existsSync(residuals), false);
  assert.equal(resumed.campaign.outcome, 'completed');

  const none = [];
  await runCampaign(baseOptions(sandbox, { resume: first.campaignId, reps: 1, runOneImpl: async (options) => { none.push(options.runId); } }));
  assert.deepEqual(none, []);
});

test('resume refuses different parameters or a different CLI version', async () => {
  const sandbox = buildSandbox();
  const runOneImpl = async (options) => writeResult(options, 'completed', 0);
  const first = await runCampaign(baseOptions(sandbox, { runOneImpl, reps: 1 }));
  const resume = (overrides) => runCampaign(baseOptions(sandbox, { runOneImpl, resume: first.campaignId, reps: 1, ...overrides }));
  await assert.rejects(resume({ reps: 2 }), /reps/);
  await assert.rejects(resume({ model: 'claude-sonnet-5-5' }), /model/);
  await assert.rejects(resume({ taskIds: [TASK_IDS[0]] }), /tasks/);
  process.env.FAKE_CLAUDE_VERSION = '9.9.9';
  try {
    await assert.rejects(resume({}), /cliVersion/);
  } finally {
    delete process.env.FAKE_CLAUDE_VERSION;
  }
  await assert.rejects(runCampaign(baseOptions(sandbox, { runOneImpl, resume: 'missing', reps: 1 })), /not found/);
});

test('claude.json is backed up outside results and checked at the end; config file changes are warned about', async () => {
  const sandbox = buildSandbox();
  fs.mkdirSync(path.join(sandbox.claudeConfigDirectory, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(sandbox.claudeConfigDirectory, 'settings.json'), '{}');
  const runOneImpl = async (options) => {
    fs.writeFileSync(path.join(sandbox.homeDirectory, '.claude.json'), '{broken');
    fs.writeFileSync(path.join(sandbox.claudeConfigDirectory, 'settings.json'), '{"changed":true}');
    return writeResult(options, 'completed', 0);
  };
  const { campaign } = await runCampaign(baseOptions(sandbox, { runOneImpl, reps: 1 }));
  assert.ok(campaign.claudeJsonBackup.startsWith(sandbox.workRoot));
  assert.equal(fs.readFileSync(campaign.claudeJsonBackup, 'utf8'), '{"account":"x"}');
  assert.ok(campaign.warnings.some((warning) => /not valid JSON/.test(warning) && warning.includes(campaign.claudeJsonBackup)));
  assert.ok(campaign.warnings.some((warning) => /settings changed/.test(warning)));
  assert.notEqual(campaign.hashesAtStart.settings, campaign.hashesAtEnd.settings);
  assert.equal(JSON.stringify(fs.readdirSync(sandbox.resultsRoot, { recursive: true })).includes('claude.json.bak'), false);
});

test('a real run through the fake CLI produces a result and uses short work paths', async () => {
  const sandbox = buildSandbox();
  const { campaign, results } = await runCampaign(baseOptions(sandbox, { taskIds: ['t0-example'], reps: 1 }));
  assert.equal(results[0].outcome.status, 'completed');
  assert.equal(results[0].env.cliVersion, '2.1.336');
  assert.deepEqual(fs.readdirSync(path.join(sandbox.workRoot, campaign.shortId)).sort(), ['claude.json.bak', 't0n1']);
  assert.equal(campaign.warnings.length, 0);
});

test('arguments are parsed into typed options', () => {
  assert.deepEqual(parseArguments(['--configs', 'lite,full', '--reps', '5', '--dry-run', '--budget-usd', '12.5']), { configs: ['lite', 'full'], reps: 5, dryRun: true, budgetUsd: 12.5 });
  assert.throws(() => parseArguments(['--nope']), /unknown/);
});

test('prune removes the cached worktrees and leaves the repository clean', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'string-prune-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo, encoding: 'utf8' }).trim();
  git('init', '-q');
  fs.writeFileSync(path.join(repo, '.gitignore'), 'eval/.cache/\n');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
  git('add', '-A');
  git('commit', '-q', '-m', 'c');
  const { directory } = resolveWorktree('HEAD', repo);
  assert.equal(git('status', '--porcelain'), '');
  assert.deepEqual(pruneWorktrees(repo), [directory]);
  assert.equal(fs.existsSync(directory), false);
  assert.equal(git('worktree', 'list').split('\n').length, 1);
});
