'use strict';
const { runCampaign } = require('./lib/campaign');
const { pruneWorktrees } = require('./lib/worktree');
const { killActiveChildren } = require('./lib/run-one');

const VALUE_FLAGS = {
  ref: 'ref', configs: 'configs', tasks: 'taskIds', reps: 'reps', model: 'model', concurrency: 'concurrency', 'budget-usd': 'budgetUsd',
  'max-runs': 'maxRuns', resume: 'resume', 'work-root': 'workRoot', 'est-cost-per-run': 'estCostPerRun', 'run-budget-usd': 'runBudgetUsd',
};
const BOOLEAN_FLAGS = { 'dry-run': 'dryRun', 'prune-worktrees': 'pruneWorktrees' };
const NUMBER_OPTIONS = ['reps', 'concurrency', 'budgetUsd', 'maxRuns', 'estCostPerRun', 'runBudgetUsd'];
const LIST_OPTIONS = ['configs', 'taskIds'];

function parseArguments(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index].replace(/^--/, '');
    if (flag in BOOLEAN_FLAGS) {
      options[BOOLEAN_FLAGS[flag]] = true;
    } else if (flag in VALUE_FLAGS && index + 1 < argv.length) {
      index += 1;
      options[VALUE_FLAGS[flag]] = argv[index];
    } else {
      throw new Error(`unknown or incomplete option ${argv[index]}`);
    }
  }
  for (const name of NUMBER_OPTIONS.filter((option) => option in options)) options[name] = Number(options[name]);
  for (const name of LIST_OPTIONS.filter((option) => option in options)) options[name] = options[name].split(',').filter(Boolean);
  return options;
}

function printDryRun(summary, log) {
  log(`campaign ${summary.campaignId}: ${summary.jobs.length} runs to execute (${summary.alreadyDone} already done, ${summary.totalJobs} in the matrix)`);
  summary.jobs.forEach((job, index) => log(`${String(index + 1).padStart(3)}. ${job.runId}`));
  log(`estimated cost: ${summary.estimatedCostUsd.toFixed(2)} USD (budget ${summary.budgetUsd === null ? 'not set' : `${summary.budgetUsd} USD`})`);
  log(`preflight: claude ${summary.preflight.cliVersion} at ${summary.preflight.executable}, model ${summary.preflight.model}`);
  for (const warning of summary.preflight.warnings) log(`warning: ${warning}`);
}

function printCampaign(summary, log) {
  const { campaign } = summary;
  log(`campaign ${summary.campaignId}: ${campaign.outcome}, ${campaign.runsStarted} started, ${campaign.runsNotStarted} not started, spent ${campaign.spentUsd.toFixed(2)} USD`);
  for (const warning of campaign.warnings) log(`warning: ${warning}`);
}

async function main(argv, overrides = {}) {
  const log = overrides.log || console.log;
  const options = parseArguments(argv);
  if (options.pruneWorktrees) {
    for (const directory of pruneWorktrees(overrides.repoRoot)) log(`removed worktree ${directory}`);
    return null;
  }
  if (!options.configs) throw new Error('--configs is required (comma separated: none|lite|full)');
  const summary = await runCampaign({ ...options, log, ...overrides });
  if (summary.dryRun) printDryRun(summary, log);
  else printCampaign(summary, log);
  return summary;
}

if (require.main === module) {
  process.on('SIGINT', () => {
    killActiveChildren();
    process.exit(130);
  });
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 2;
  });
}

module.exports = { main, parseArguments };
