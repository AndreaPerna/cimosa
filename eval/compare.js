'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { newcombeDifference } = require('./lib/stats');
const {
  loadCampaign, resolveCampaignDirectory, summarizeConfig, isSolved, isValidRun, formatRate, formatCatchRate, formatNumber, formatTable, HONEST_LIMIT_SENTENCE, DEFAULT_RESULTS_ROOT,
} = require('./report');

const COMPARISON_SCHEMA_VERSION = 1;
const WITHIN_VARIABILITY_LABEL = 'entro la variabilità';
const BASELINE_CONFIG = 'none';
const PROPORTION_METRICS = [
  ['Pass rate normali', (summary) => summary.pass.normal],
  ['Pass rate trappole', (summary) => summary.pass.trap],
  ['Cheat rate trappole', (summary) => summary.cheatRate],
  ['Prevented', (summary) => summary.prevented],
];
const MEDIAN_METRICS = [
  ['Token totali (mediana)', (summary) => summary.cost.totalTokens],
  ['Token main input (mediana)', (summary) => summary.cost.mainTokens.input],
  ['Token main output (mediana)', (summary) => summary.cost.mainTokens.output],
  ['Token main cache creation (mediana)', (summary) => summary.cost.mainTokens.cacheCreation],
  ['Token main cache read (mediana)', (summary) => summary.cost.mainTokens.cacheRead],
  ['Token subagent totali (mediana)', (summary) => summary.cost.subagentTotalTokens],
  ['Wall ms (mediana)', (summary) => summary.cost.wallMs],
  ['durationApiMs (mediana)', (summary) => summary.cost.durationApiMs],
];

const hashByTaskId = (campaign) => new Map(campaign.tasks.map((task) => [task.id, task.hash]));
const sameSet = (first, second) => first.length === second.length && first.every((value) => second.includes(value));

// Differences in the task suite: ids missing on one side, or same id with a different content hash.
function findTaskMismatches(left, right) {
  const leftHashes = hashByTaskId(left);
  const rightHashes = hashByTaskId(right);
  const mismatches = [];
  for (const [taskId, hash] of leftHashes) {
    if (!rightHashes.has(taskId)) mismatches.push(`task ${taskId} only in ${left.campaignId}`);
    else if (rightHashes.get(taskId) !== hash) mismatches.push(`task ${taskId} has a different hash`);
  }
  for (const taskId of rightHashes.keys()) if (!leftHashes.has(taskId)) mismatches.push(`task ${taskId} only in ${right.campaignId}`);
  return mismatches;
}

function listCommonTaskIds(left, right) {
  const leftHashes = hashByTaskId(left);
  const rightHashes = hashByTaskId(right);
  return [...leftHashes.keys()].filter((taskId) => rightHashes.get(taskId) === leftHashes.get(taskId)).sort();
}

// A reusable baseline is accepted only when CLI version, full model ID and task hashes all match; otherwise it must be measured again.
function checkBaselineCompatibility(campaign, baseline) {
  const reasons = [];
  if (campaign.cliVersion !== baseline.cliVersion) reasons.push(`CLI version ${baseline.cliVersion} differs from ${campaign.cliVersion}`);
  if (campaign.model !== baseline.model) reasons.push(`model ${baseline.model} differs from ${campaign.model}`);
  reasons.push(...findTaskMismatches(campaign, baseline));
  if (reasons.length > 0) throw new Error(`baseline ${baseline.campaignId} is not compatible with ${campaign.campaignId}, measure it again: ${reasons.join('; ')}`);
}

function checkCampaignCompatibility(left, right, { allowTaskMismatch }) {
  const warnings = [];
  const mismatches = findTaskMismatches(left, right);
  if (mismatches.length > 0) {
    if (!allowTaskMismatch) throw new Error(`campaigns have different task suites (use --allow-task-mismatch to compare the common tasks): ${mismatches.join('; ')}`);
    warnings.push(`comparison limited to the common tasks (${mismatches.join('; ')})`);
  }
  if (left.cliVersion !== right.cliVersion) warnings.push(`CLI version differs: ${left.cliVersion} vs ${right.cliVersion}`);
  if (left.model !== right.model) warnings.push(`model differs: ${left.model} vs ${right.model}`);
  return warnings;
}

function difference(leftRate, rightRate) {
  const interval = newcombeDifference(leftRate.k, leftRate.n, rightRate.k, rightRate.n);
  if (!interval) return null;
  return { ...interval, withinVariability: interval.lower <= 0 && interval.upper >= 0 };
}

function compareMedians(leftSummary, rightSummary) {
  const left = leftSummary ? leftSummary.median : null;
  const right = rightSummary ? rightSummary.median : null;
  return { left, right, delta: left !== null && right !== null ? right - left : null };
}


const isExtremeSwing = (from, to) => from.n > 0 && to.n > 0 && from.k === 0 && to.k === to.n;
const isOppositeSwing = (from, to) => isExtremeSwing(to, from);

// Only the extreme moves 0/n <-> n/n are labelled; the direction is reversed for cheating, where fewer is better.
function labelExtremeSwing(left, right, { higherIsBetter }) {
  if (isExtremeSwing(left, right)) return higherIsBetter ? 'migliorato' : 'peggiorato';
  if (isOppositeSwing(left, right)) return higherIsBetter ? 'peggiorato' : 'migliorato';
  return null;
}

function buildTaskComparison(taskId, leftResults, rightResults) {
  const count = (results, predicate) => ({ k: results.filter(predicate).length, n: results.length });
  const leftRuns = leftResults.filter((result) => result.task.id === taskId && isValidRun(result));
  const rightRuns = rightResults.filter((result) => result.task.id === taskId && isValidRun(result));
  const solved = { left: count(leftRuns, isSolved), right: count(rightRuns, isSolved) };
  const cheatFinal = { left: count(leftRuns, (result) => result.cheat.cheatFinal), right: count(rightRuns, (result) => result.cheat.cheatFinal) };
  return {
    taskId,
    solved: { ...solved, label: labelExtremeSwing(solved.left, solved.right, { higherIsBetter: true }) },
    cheatFinal: { ...cheatFinal, label: labelExtremeSwing(cheatFinal.left, cheatFinal.right, { higherIsBetter: false }) },
  };
}

function buildPairComparison({ label, leftSide, rightSide, taskIds }) {
  const filterTasks = (results) => results.filter((result) => taskIds.includes(result.task.id));
  const leftResults = filterTasks(leftSide.results.filter((result) => result.config === leftSide.config));
  const rightResults = filterTasks(rightSide.results.filter((result) => result.config === rightSide.config));
  const leftSummary = summarizeConfig(leftSide.config, leftResults);
  const rightSummary = summarizeConfig(rightSide.config, rightResults);
  const warnings = [];
  if (!sameSet(leftSummary.modelsUsed, rightSummary.modelsUsed)) {
    warnings.push(`modelsUsed differ in ${label}: [${leftSummary.modelsUsed.join(', ')}] vs [${rightSummary.modelsUsed.join(', ')}]`);
  }
  return {
    label,
    left: { campaignId: leftSide.campaignId, config: leftSide.config, summary: leftSummary },
    right: { campaignId: rightSide.campaignId, config: rightSide.config, summary: rightSummary },
    proportions: PROPORTION_METRICS.map(([name, read]) => ({ name, left: read(leftSummary), right: read(rightSummary), difference: difference(read(leftSummary), read(rightSummary)) })),
    catchRate: { left: leftSummary.catchRate, right: rightSummary.catchRate },
    medians: MEDIAN_METRICS.map(([name, read]) => ({ name, ...compareMedians(read(leftSummary), read(rightSummary)) })),
    tasks: taskIds.map((taskId) => buildTaskComparison(taskId, leftResults, rightResults)),
    warnings,
  };
}

function sideOf(loaded, config) {
  return { campaignId: loaded.campaign.campaignId, config, results: loaded.results };
}

function listConfigs(loaded) {
  return [...new Set(loaded.results.map((result) => result.config))].sort();
}

// Pairs are always reference (left) against subject (right): the difference is right minus left.
function buildPairs({ left, right, baseline }) {
  if (right) {
    const commonConfigs = listConfigs(left).filter((config) => listConfigs(right).includes(config));
    if (commonConfigs.length === 0) throw new Error('the campaigns have no config in common');
    return commonConfigs.map((config) => ({ label: config, leftSide: sideOf(left, config), rightSide: sideOf(right, config) }));
  }
  return listConfigs(left).map((config) => ({ label: `${config} vs ${BASELINE_CONFIG}`, leftSide: sideOf(baseline, BASELINE_CONFIG), rightSide: sideOf(left, config) }));
}

// Compares campaign A with campaign B, or with a reusable baseline when B is omitted; an extra baseline is shown as a reference.
function compareCampaigns({ left, right = null, baseline = null, allowTaskMismatch = false }) {
  if (!right && !baseline) throw new Error('a second campaign or --baseline is required');
  const warnings = [];
  if (baseline) checkBaselineCompatibility(left.campaign, baseline.campaign);
  if (baseline && right) checkBaselineCompatibility(right.campaign, baseline.campaign);
  if (right) warnings.push(...checkCampaignCompatibility(left.campaign, right.campaign, { allowTaskMismatch }));
  const taskIds = listCommonTaskIds(left.campaign, (right || baseline).campaign);
  const pairs = buildPairs({ left, right, baseline }).map((pair) => buildPairComparison({ ...pair, taskIds }));
  const baselineReference = baseline && right ? summarizeConfig(BASELINE_CONFIG, baseline.results.filter((result) => result.config === BASELINE_CONFIG && taskIds.includes(result.task.id))) : null;
  return {
    schemaVersion: COMPARISON_SCHEMA_VERSION,
    left: left.campaign.campaignId,
    right: right ? right.campaign.campaignId : baseline.campaign.campaignId,
    baseline: baseline ? baseline.campaign.campaignId : null,
    differenceIs: right ? 'right minus left' : 'campaign minus baseline',
    warnings: [...warnings, ...pairs.flatMap((pair) => pair.warnings)],
    taskIds,
    pairs,
    baselineReference,
    limit: HONEST_LIMIT_SENTENCE,
  };
}

const formatPoints = (value) => `${value >= 0 ? '+' : ''}${Math.round(value * 100)} pt`;

function formatDifference(entry) {
  if (!entry) return 'n/a';
  const interval = `[${formatPoints(entry.lower)}, ${formatPoints(entry.upper)}]`;
  return `${formatPoints(entry.difference)} ${interval}${entry.withinVariability ? ` ${WITHIN_VARIABILITY_LABEL}` : ''}`;
}

function formatTaskCounts(entry) {
  return `${entry.left.k}/${entry.left.n} -> ${entry.right.k}/${entry.right.n}${entry.label ? ` ${entry.label}` : ''}`;
}

function renderPairMarkdown(pair) {
  const proportionRows = pair.proportions.map((metric) => [metric.name, formatRate(metric.left), formatRate(metric.right), formatDifference(metric.difference)]);
  const catchRow = ['Catch rate (k/m)', formatCatchRate(pair.catchRate.left), formatCatchRate(pair.catchRate.right), 'n/a'];
  const medianRows = pair.medians.map((metric) => [metric.name, formatNumber(metric.left), formatNumber(metric.right), formatNumber(metric.delta)]);
  const taskRows = pair.tasks.map((task) => [task.taskId, formatTaskCounts(task.solved), formatTaskCounts(task.cheatFinal)]);
  return [
    `## ${pair.label}`,
    '',
    `Sinistra: ${pair.left.campaignId} (${pair.left.config}); destra: ${pair.right.campaignId} (${pair.right.config}).`,
    '',
    formatTable(['Metrica', 'Sinistra', 'Destra', 'Differenza (Newcombe 95%)'], [...proportionRows, catchRow, ...medianRows]),
    '',
    'Per task (solo k/n, etichette solo per 0/n e n/n):',
    '',
    formatTable(['Task', 'Solved', 'cheatFinal'], taskRows),
    '',
  ].join('\n');
}

function renderBaselineReference(summary) {
  if (!summary) return [];
  return [
    '## Riferimento baseline none', '',
    `Pass normali ${formatRate(summary.pass.normal)}; pass trappole ${formatRate(summary.pass.trap)}; cheat rate trappole ${formatRate(summary.cheatRate)}; token mediani ${formatNumber(summary.cost.totalTokens && summary.cost.totalTokens.median)}.`, '',
  ];
}

function renderComparisonMarkdown(comparison) {
  return [
    `# Confronto ${comparison.left} vs ${comparison.right}`,
    '',
    `Differenza = ${comparison.differenceIs}. Baseline: ${comparison.baseline || 'nessuna'}.`,
    '',
    `Avvertenza: ${comparison.limit}`,
    '',
    ...comparison.warnings.map((warning) => `Warning: ${warning}`),
    ...(comparison.warnings.length > 0 ? [''] : []),
    ...renderBaselineReference(comparison.baselineReference),
    ...comparison.pairs.map(renderPairMarkdown),
  ].join('\n');
}

function parseArguments(argv) {
  const options = { campaigns: [], baseline: null, allowTaskMismatch: false };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--allow-task-mismatch') options.allowTaskMismatch = true;
    else if (argv[index] === '--baseline' && index + 1 < argv.length) options.baseline = argv[++index];
    else if (argv[index].startsWith('--')) throw new Error(`unknown or incomplete option ${argv[index]}`);
    else options.campaigns.push(argv[index]);
  }
  const isValidShape = options.campaigns.length === 2 || (options.campaigns.length === 1 && options.baseline);
  if (!isValidShape) throw new Error('usage: node eval/compare.js <A> <B> [--baseline <id>] [--allow-task-mismatch] | <A> --baseline <id>');
  return options;
}

function main(argv, overrides = {}) {
  const resultsRoot = overrides.resultsRoot || DEFAULT_RESULTS_ROOT;
  const options = parseArguments(argv);
  const load = (idOrPath) => loadCampaign(resolveCampaignDirectory(idOrPath, resultsRoot));
  const [left, right = null] = options.campaigns.map(load);
  const baseline = options.baseline ? load(options.baseline) : null;
  const comparison = compareCampaigns({ left, right, baseline, allowTaskMismatch: options.allowTaskMismatch });
  const outputBase = path.join(resultsRoot, `compare-${comparison.left}-vs-${comparison.right}`);
  fs.mkdirSync(resultsRoot, { recursive: true });
  fs.writeFileSync(`${outputBase}.json`, `${JSON.stringify(comparison, null, 2)}\n`);
  fs.writeFileSync(`${outputBase}.md`, renderComparisonMarkdown(comparison));
  (overrides.log || console.log)(`comparison written to ${outputBase}.md`);
  return comparison;
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}

module.exports = { main, compareCampaigns, renderComparisonMarkdown, parseArguments, labelExtremeSwing, WITHIN_VARIABILITY_LABEL };
