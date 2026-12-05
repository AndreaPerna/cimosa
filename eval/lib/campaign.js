'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadTask } = require('./task');
const { resolveWorktree, resolveSha } = require('./worktree');
const { resolveClaudeExecutable } = require('./env');
const { DEFAULT_WORK_ROOT } = require('./workspace');
const { runPool } = require('./pool');
const { runOne, harvestResiduals } = require('./run-one');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const CONFIGS = ['none', 'lite', 'full'];
const PLUGIN_CONFIGS = ['lite', 'full'];
const EXCLUDED_DEFAULT_TASKS = ['t0-example'];
const DEFAULT_REPS = { baseline: 3, plugin: 5 };
const DEFAULT_ESTIMATED_COST_PER_RUN_USD = 0.5;
const CAMPAIGN_SCHEMA_VERSION = 1;
const RESUME_FROZEN_FIELDS = ['ref', 'sha', 'model', 'configs', 'reps', 'tasks'];

const readJsonOrNull = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
};

function hashFileIfPresent(file) {
  return fs.existsSync(file) ? crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') : null;
}

// Only full model IDs are accepted: aliases such as "sonnet" can move to another model between campaigns.
function isFullModelId(model) {
  return typeof model === 'string' && /^claude-/.test(model) && /\d/.test(model);
}

function listDefaultTaskIds(tasksRoot) {
  return fs.readdirSync(tasksRoot)
    .filter((name) => !name.startsWith('_') && !EXCLUDED_DEFAULT_TASKS.includes(name) && fs.existsSync(path.join(tasksRoot, name, 'task.json')))
    .sort();
}

// Interleaved by repetition, so stopping early leaves balanced data. The work id is short to keep Windows paths short.
function buildRunMatrix({ taskIds, configs, reps }) {
  const jobs = [];
  for (let rep = 1; rep <= reps; rep += 1) {
    taskIds.forEach((taskId, taskIndex) => {
      for (const config of configs) {
        jobs.push({ taskId, config, rep, runId: `${taskId}__${config}__r${rep}`, workRunId: `t${taskIndex}${config[0]}${rep}` });
      }
    });
  }
  return jobs;
}

// The reported $ may be missing or subscription-based, so the larger of it and the token-based estimate is spent.
function computeRunSpendUsd(result) {
  const cost = (result && result.cost) || {};
  return Math.max(cost.totalCostUsd || 0, cost.estCostUsdFromTokens || 0);
}

function estimateRunCostUsd(config, results, fallbackUsd) {
  const spends = results.filter((result) => result.config === config && result.outcome.status !== 'infra_error').map(computeRunSpendUsd);
  return spends.length > 0 ? spends.reduce((sum, spend) => sum + spend, 0) / spends.length : fallbackUsd;
}

function buildCampaignId(now, sha) {
  const stamp = now.toISOString().slice(0, 16).replace(':', '-');
  return `${stamp}__${sha ? sha.slice(0, 7) : 'none'}`;
}

const buildShortCampaignId = (campaignId) => `c${crypto.createHash('sha256').update(campaignId).digest('hex').slice(0, 6)}`;

function readCliVersion(executable, executableArgsPrefix) {
  const output = execFileSync(executable, [...executableArgsPrefix, '--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return output.trim().split(/\s+/)[0];
}

function readHarnessState(repoRoot) {
  const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  return { harnessSha: git('rev-parse', 'HEAD'), evalDirty: git('status', '--porcelain', '--', 'eval').length > 0 };
}

function hashClaudeConfigFiles(claudeConfigDirectory) {
  return {
    settings: hashFileIfPresent(path.join(claudeConfigDirectory, 'settings.json')),
    installedPlugins: hashFileIfPresent(path.join(claudeConfigDirectory, 'plugins', 'installed_plugins.json')),
  };
}

function describeHashChanges(before, after) {
  return Object.keys(before).filter((name) => before[name] !== after[name]).map((name) => `${name} changed during the campaign`);
}

function backupClaudeJson(homeDirectory, backupDirectory) {
  const source = path.join(homeDirectory, '.claude.json');
  if (!fs.existsSync(source)) return null;
  fs.mkdirSync(backupDirectory, { recursive: true });
  const backupPath = path.join(backupDirectory, 'claude.json.bak');
  fs.copyFileSync(source, backupPath);
  return backupPath;
}

function checkClaudeJson(homeDirectory, backupPath) {
  const source = path.join(homeDirectory, '.claude.json');
  if (!fs.existsSync(source)) return backupPath ? [`${source} is missing after the campaign; backup at ${backupPath}`] : [];
  return readJsonOrNull(source) === null ? [`${source} is not valid JSON after the campaign; backup at ${backupPath}`] : [];
}

function validateOptions({ model, configs, reps, concurrency, budgetUsd, dryRun }) {
  if (!isFullModelId(model)) throw new Error('--model must be a full model ID (e.g. claude-haiku-4-5-20251001), aliases are not accepted');
  if (configs.length === 0 || configs.some((config) => !CONFIGS.includes(config))) throw new Error(`--configs must list values of ${CONFIGS.join('|')}`);
  if (configs.includes('none') && configs.some((config) => PLUGIN_CONFIGS.includes(config))) {
    throw new Error('the baseline (none) is a separate campaign: run it without lite or full');
  }
  if (!Number.isInteger(reps) || reps <= 0) throw new Error('--reps must be a positive integer');
  if (!Number.isInteger(concurrency) || concurrency <= 0) throw new Error('--concurrency must be a positive integer');
  if (!dryRun && !(budgetUsd > 0)) throw new Error('--budget-usd is required (a positive number) unless --dry-run');
}

function buildFrozenCampaign({ campaignId, ref, sha, model, configs, reps, tasks, cliVersion, grader = false, harness }) {
  return {
    schemaVersion: CAMPAIGN_SCHEMA_VERSION,
    campaignId,
    createdAt: new Date().toISOString(),
    ref,
    sha,
    model,
    configs,
    reps,
    tasks: tasks.map((task) => ({ id: task.id, hash: task.hash })),
    cliVersion,
    nodeVersion: process.version,
    harnessSha: harness.harnessSha,
    evalDirty: harness.evalDirty,
    grader,
  };
}

// A resumed campaign must keep its frozen parameters, CLI version and task hashes.
function assertResumeCompatible(saved, requested) {
  const mismatches = RESUME_FROZEN_FIELDS.filter((field) => JSON.stringify(saved[field]) !== JSON.stringify(requested[field]));
  if (saved.cliVersion !== requested.cliVersion) mismatches.push('cliVersion');
  if (mismatches.length > 0) throw new Error(`--resume refused: ${mismatches.join(', ')} differ from the saved campaign`);
}

function readCompletedResults(runsDirectory, jobs) {
  return jobs.map((job) => ({ job, result: readJsonOrNull(path.join(runsDirectory, job.runId, 'result.json')) })).filter((entry) => entry.result);
}

function discardIncompleteRun({ job, runsDirectory, workCampaignDirectory, claudeConfigDirectory }) {
  const runDirectory = path.join(runsDirectory, job.runId);
  const workRunDirectory = path.join(workCampaignDirectory, job.workRunId);
  if (fs.existsSync(runDirectory) || fs.existsSync(workRunDirectory)) {
    fs.mkdirSync(runDirectory, { recursive: true });
    harvestResiduals({ claudeConfigDirectory, workDirectory: path.join(workRunDirectory, 'work'), runResultsDirectory: runDirectory });
  }
  fs.rmSync(runDirectory, { recursive: true, force: true });
  fs.rmSync(workRunDirectory, { recursive: true, force: true });
}

function buildPreflight({ claudeConfigDirectory, executable, cliVersion, model }) {
  const warnings = [];
  if (fs.existsSync(path.join(claudeConfigDirectory, 'CLAUDE.md'))) {
    warnings.push(`${path.join(claudeConfigDirectory, 'CLAUDE.md')} exists: its exclusion by --setting-sources is not verified`);
  }
  return { executable, cliVersion, model, warnings };
}

/**
 * Plans (dryRun) or runs a campaign. Returns a summary; the frozen parameters and the outcome live in
 * <resultsRoot>/<campaignId>/campaign.json.
 */
async function runCampaign(options) {
  const {
    ref = null, model, configs, reps = null, taskIds = null, concurrency = 1, budgetUsd = null, maxRuns = null, dryRun = false, resume = null,
    estCostPerRun = DEFAULT_ESTIMATED_COST_PER_RUN_USD, runBudgetUsd = null, workRoot = DEFAULT_WORK_ROOT,
    repoRoot = REPO_ROOT, tasksRoot = path.join(repoRoot, 'eval', 'tasks'), resultsRoot = path.join(repoRoot, 'eval', 'results'),
    claudeConfigDirectory = path.join(os.homedir(), '.claude'), homeDirectory = os.homedir(), executableArgsPrefix = [],
    claudeExecutable = resolveClaudeExecutable(), runOneImpl = runOne, now = new Date(), log = () => {},
  } = options;
  const hasPlugin = configs.some((config) => PLUGIN_CONFIGS.includes(config));
  const effectiveReps = reps === null ? (hasPlugin ? DEFAULT_REPS.plugin : DEFAULT_REPS.baseline) : reps;
  validateOptions({ model, configs, reps: effectiveReps, concurrency, budgetUsd, dryRun });
  if (!claudeExecutable) throw new Error('claude.exe not found on PATH');

  const effectiveTaskIds = taskIds || listDefaultTaskIds(tasksRoot);
  const tasks = effectiveTaskIds.map((taskId) => loadTask(tasksRoot, taskId));
  const sha = hasPlugin ? resolveSha(ref || 'HEAD', repoRoot) : null;
  const cliVersion = readCliVersion(claudeExecutable, executableArgsPrefix);
  const preflight = buildPreflight({ claudeConfigDirectory, executable: claudeExecutable, cliVersion, model });
  const jobs = buildRunMatrix({ taskIds: effectiveTaskIds, configs, reps: effectiveReps });
  const requested = buildFrozenCampaign({ campaignId: null, ref: hasPlugin ? (ref || 'HEAD') : null, sha, model, configs, reps: effectiveReps, tasks, cliVersion, harness: readHarnessState(repoRoot) });

  const campaignId = resume || buildCampaignId(now, sha);
  const campaignDirectory = path.join(resultsRoot, campaignId);
  const campaignFile = path.join(campaignDirectory, 'campaign.json');
  const runsDirectory = path.join(campaignDirectory, 'runs');
  const saved = resume ? readJsonOrNull(campaignFile) : null;
  if (resume && !saved) throw new Error(`--resume ${resume}: ${campaignFile} not found`);
  if (saved) assertResumeCompatible(saved, requested);
  if (!resume && fs.existsSync(campaignFile)) throw new Error(`campaign ${campaignId} already exists: use --resume ${campaignId}`);

  const existing = readCompletedResults(runsDirectory, jobs);
  const doneRunIds = new Set(existing.filter(({ result }) => result.outcome.status !== 'infra_error').map(({ job }) => job.runId));
  const pendingJobs = jobs.filter((job) => !doneRunIds.has(job.runId));
  const doneResults = existing.filter(({ job }) => doneRunIds.has(job.runId)).map(({ result }) => result);
  const estimateFor = (config, results) => estimateRunCostUsd(config, results, estCostPerRun);

  if (dryRun) {
    const plannedJobs = maxRuns === null ? pendingJobs : pendingJobs.slice(0, maxRuns);
    const estimatedCostUsd = plannedJobs.reduce((sum, job) => sum + estimateFor(job.config, doneResults), 0);
    return { dryRun: true, campaignId, jobs: plannedJobs, totalJobs: jobs.length, alreadyDone: doneRunIds.size, estimatedCostUsd, preflight, budgetUsd };
  }

  const shortId = buildShortCampaignId(campaignId);
  const workCampaignDirectory = path.join(workRoot, shortId);
  const worktree = hasPlugin ? resolveWorktree(ref || 'HEAD', repoRoot) : null;
  const hashesAtStart = hashClaudeConfigFiles(claudeConfigDirectory);
  const claudeJsonBackup = backupClaudeJson(homeDirectory, workCampaignDirectory);
  const campaign = {
    ...(saved || { ...requested, campaignId }), shortId, hashesAtStart, claudeJsonBackup, warnings: [...preflight.warnings], budgetUsd, maxRuns, concurrency, outcome: null,
  };
  writeJson(campaignFile, campaign);
  for (const job of pendingJobs) discardIncompleteRun({ job, runsDirectory, workCampaignDirectory, claudeConfigDirectory });

  const allResults = [...doneResults];
  const priceWarnedModels = new Set();
  let spentUsd = doneResults.reduce((sum, result) => sum + computeRunSpendUsd(result), 0);
  const tasksById = new Map(tasks.map((task) => [task.id, task]));

  const shouldStart = ({ job, activeCount, startedCount }) => {
    if (maxRuns !== null && startedCount >= maxRuns) return { ok: false, reason: 'max_runs_reached' };
    const runEstimate = estimateFor(job.config, allResults);
    if (spentUsd + runEstimate * (activeCount + 1) > budgetUsd) return { ok: false, reason: 'budget_abort' };
    return { ok: true };
  };
  const execute = async (job) => {
    log(`start ${job.runId}`);
    const result = await runOneImpl({
      task: tasksById.get(job.taskId), config: job.config, rep: job.rep, campaignId, runId: job.runId, workRunId: job.workRunId, workCampaignId: shortId,
      model, pluginDirectory: worktree && worktree.directory, pluginRef: worktree ? (ref || 'HEAD') : null, pluginSha: worktree && worktree.sha,
      workRoot, resultsRoot, claudeConfigDirectory, claudeExecutable, executableArgsPrefix, expectedCliVersion: cliVersion, maxBudgetUsd: runBudgetUsd, harnessSha: campaign.harnessSha,
    });
    allResults.push(result);
    spentUsd += computeRunSpendUsd(result);
    if (result.cost && result.cost.estCostUsdFromTokens === null && result.cost.totalTokens > 0) {
      for (const usedModel of result.env.modelsUsed.filter((name) => !priceWarnedModels.has(name))) priceWarnedModels.add(usedModel);
    }
    log(`end ${job.runId}: ${result.outcome.status}, solved=${result.quality.solved}`);
  };

  let poolSummary;
  try {
    poolSummary = await runPool({ jobs: pendingJobs, concurrency, shouldStart, execute });
  } finally {
    campaign.hashesAtEnd = hashClaudeConfigFiles(claudeConfigDirectory);
  }
  if (priceWarnedModels.size > 0) campaign.warnings.push(`no price table entry for ${[...priceWarnedModels].join(', ')}: only the reported cost counts for the cost guard`);
  campaign.warnings.push(...describeHashChanges(hashesAtStart, campaign.hashesAtEnd), ...checkClaudeJson(homeDirectory, claudeJsonBackup));
  Object.assign(campaign, {
    endedAt: new Date().toISOString(), outcome: poolSummary.stoppedReason || 'completed', runsStarted: poolSummary.started, runsNotStarted: poolSummary.notStarted.length, spentUsd,
    modelsUsed: [...new Set(allResults.flatMap((result) => result.env.modelsUsed))].sort(),
  });
  writeJson(campaignFile, campaign);
  return { dryRun: false, campaignId, campaign, results: allResults };
}

module.exports = {
  runCampaign, buildRunMatrix, computeRunSpendUsd, estimateRunCostUsd, isFullModelId, listDefaultTaskIds, buildCampaignId, buildShortCampaignId,
  DEFAULT_ESTIMATED_COST_PER_RUN_USD, CONFIGS,
};
