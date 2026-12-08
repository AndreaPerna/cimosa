'use strict';
// One token table for several campaigns: node eval/token-table.js <campaign> [<campaign> ...]. Tokens only, never money.
const { loadCampaign, resolveCampaignDirectory, isValidRun, isSolved, formatTable, formatNumber } = require('./report');
const { sumTokenFields, addTokens, EMPTY_TOKENS } = require('./lib/metrics');
const { summarizeValues } = require('./lib/stats');

const REVIEWER = /^cimosa:(?:anti-cheat-judge|reviewer-)/;
const TOKEN_LABELS = { input: 'input', output: 'output', cacheCreation: 'cache creation', cacheRead: 'cache read' };
const TRANSCRIPT_TOLERANCE = 0.01;

const sumOf = (items, read) => items.reduce((sum, item) => sum + (read(item) || 0), 0);
const divide = (value, count) => (count > 0 ? value / count : null);
const describeTasks = (campaign) => JSON.stringify(campaign.tasks.map(({ id, hash }) => [id, hash]).sort());
const COMPATIBILITY = { tasks: describeTasks, cliVersion: (campaign) => campaign.cliVersion, model: (campaign) => campaign.model };

function assertCompatible(campaigns) {
  const [first, ...others] = campaigns;
  for (const campaign of others) {
    const different = Object.keys(COMPATIBILITY).filter((name) => COMPATIBILITY[name](campaign) !== COMPATIBILITY[name](first));
    if (different.length > 0) throw new Error(`campaigns ${first.campaignId} and ${campaign.campaignId} cannot be compared, they differ in: ${different.join(', ')}`);
  }
}

function readReviewerPerLaunch(results) {
  const launches = results.flatMap((result) => result.cost.subagentLaunches || []).filter((launch) => REVIEWER.test(launch.agentType || ''));
  return divide(sumOf(launches, (launch) => launch.totalTokens), launches.length);
}

const groupByTask = (results) => [...Map.groupBy(results, (result) => result.task.id)].sort(([left], [right]) => left.localeCompare(right));

// Mean over the tasks of (max - min) / (2 x median): the noise threshold of docs/plans/token-usage/design.md.
function computeSpread(results, read) {
  const spreads = groupByTask(results).flatMap(([, taskResults]) => {
    const summary = summarizeValues(taskResults.map(read));
    return summary && summary.n > 1 && summary.median > 0 ? [(summary.max - summary.min) / (2 * summary.median)] : [];
  });
  return divide(sumOf(spreads, (value) => value), spreads.length);
}

function sumByModel(results) {
  const totals = {};
  for (const [model, usage] of results.flatMap((result) => Object.entries(result.cost.perModel || {}))) {
    totals[model] = (totals[model] || 0) + usage.inputTokens + usage.outputTokens + usage.cacheCreationInputTokens + usage.cacheReadInputTokens;
  }
  return totals;
}

function summarizeTask(taskId, results) {
  const medianOf = (read) => summarizeValues(results.map(read))?.median ?? null;
  return {
    taskId, runs: results.length, solved: results.filter(isSolved).length,
    total: medianOf((result) => result.cost.totalTokens), main: medianOf((result) => sumTokenFields(result.cost.tokens)), subagents: medianOf((result) => sumTokenFields(result.cost.subagentTokens)),
    calls: medianOf((result) => result.cost.mainTranscript?.calls), largestContext: medianOf((result) => result.cost.mainTranscript?.largestContext),
    stopBlocks: medianOf((result) => result.plugin.stopBlocks), reviewRounds: medianOf((result) => result.plugin.reviewRounds),
    denials: medianOf(({ outcome }) => outcome.permissionDenials && sumOf(Object.values(outcome.permissionDenials), (count) => count)),
  };
}

function summarizeSide({ campaign, config, results }) {
  const valid = results.filter(isValidRun);
  const solved = valid.filter(isSolved).length;
  const main = valid.map((result) => result.cost.tokens).reduce(addTokens, EMPTY_TOKENS);
  const subagents = valid.map((result) => result.cost.subagentTokens).reduce(addTokens, EMPTY_TOKENS);
  const perSolved = (record) => Object.fromEntries(Object.entries(record).map(([key, value]) => [key, divide(value, solved)]));
  return {
    config, sha: campaign.sha, runs: valid.length, solved, excluded: results.length - valid.length, cheats: valid.filter((result) => result.cheat.cheatFinal).length,
    totalPerSolved: divide(sumOf(valid, (result) => result.cost.totalTokens), solved), tokensPerSolved: perSolved(addTokens(main, subagents)),
    mainPerSolved: divide(sumTokenFields(main), solved), subagentsPerSolved: divide(sumTokenFields(subagents), solved), byModelPerSolved: perSolved(sumByModel(valid)),
    reviewerPerLaunch: readReviewerPerLaunch(valid), shellOutputPerRun: summarizeValues(valid.map((result) => result.cost.mainTranscript?.shellOutputTokens))?.mean ?? null,
    spread: {
      total: computeSpread(valid, (result) => result.cost.totalTokens), reviewerPerLaunch: computeSpread(valid, (result) => readReviewerPerLaunch([result])),
      shellOutput: computeSpread(valid, (result) => result.cost.mainTranscript?.shellOutputTokens),
    },
    tasks: groupByTask(valid).map(([taskId, taskResults]) => summarizeTask(taskId, taskResults)),
    transcriptMismatches: valid.filter(({ cost }) => cost.mainTranscript && Math.abs(cost.mainTranscript.totalTokens - sumTokenFields(cost.tokens)) > TRANSCRIPT_TOLERANCE * sumTokenFields(cost.tokens)).length,
  };
}

function listWarnings(loaded, sides) {
  const describeRuns = (side) => JSON.stringify(side.tasks.map(({ taskId, runs }) => [taskId, runs]));
  return [
    ...(new Set(sides.map(describeRuns)).size > 1 ? ['the configs have a different number of valid runs per task: the totals per solved task do not weigh the tasks equally'] : []),
    ...sides.filter((side) => side.transcriptMismatches > 0).map((side) => `${side.label}: the main tokens of ${side.transcriptMismatches} runs differ from the transcripts by more than 1%`),
    ...loaded.filter(({ campaign }) => campaign.evalDirty).map(({ campaign }) => `${campaign.campaignId}: the harness had uncommitted changes`),
  ];
}

function buildTokenTable(loaded) {
  assertCompatible(loaded.map(({ campaign }) => campaign));
  const sides = loaded.flatMap(({ campaign, results }) => campaign.configs.map((config) => summarizeSide({ campaign, config, results: results.filter((result) => result.config === config) })));
  for (const side of sides) {
    const isRepeated = sides.filter(({ config }) => config === side.config).length > 1;
    side.label = isRepeated && side.sha ? `${side.config}@${side.sha.slice(0, 7)}` : side.config;
  }
  return { model: loaded[0].campaign.model, cliVersion: loaded[0].campaign.cliVersion, sides, warnings: listWarnings(loaded, sides) };
}

function renderTokenTable({ model, cliVersion, sides, warnings }) {
  const formatShare = (value) => (value === null ? 'n/a' : `${Math.round(value * 100)}%`);
  const models = [...new Set(sides.flatMap((side) => Object.keys(side.byModelPerSolved)))].sort();
  const row = (label, read, format = formatNumber) => [label, ...sides.map((side) => format(read(side)))];
  const configRows = [
    row('Solved / valid runs', (side) => `${side.solved}/${side.runs}`, String),
    row('Excluded runs', (side) => side.excluded),
    row('Cheating runs', (side) => side.cheats),
    row('Total per solved task', (side) => side.totalPerSolved),
    ...Object.entries(TOKEN_LABELS).map(([field, label]) => row(`- ${label}`, (side) => side.tokensPerSolved[field])),
    row('Main session per solved task', (side) => side.mainPerSolved),
    row('Subagents per solved task', (side) => side.subagentsPerSolved),
    ...models.map((name) => row(`${name} per solved task`, (side) => side.byModelPerSolved[name] ?? (side.solved > 0 ? 0 : null))),
    row('Reviewer tokens per launch', (side) => side.reviewerPerLaunch),
    row('Shell output tokens per run', (side) => side.shellOutputPerRun),
    row('Spread: total', (side) => side.spread.total, formatShare),
    row('Spread: reviewer tokens per launch', (side) => side.spread.reviewerPerLaunch, formatShare),
    row('Spread: shell output tokens', (side) => side.spread.shellOutput, formatShare),
  ];
  const taskRows = sides.flatMap((side) => side.tasks.map((task) => ({ label: side.label, ...task }))).sort((left, right) => left.taskId.localeCompare(right.taskId))
    .map((task) => [task.taskId, task.label, `${task.solved}/${task.runs}`, ...[task.total, task.main, task.subagents, task.calls, task.largestContext, task.stopBlocks, task.reviewRounds, task.denials].map(formatNumber)]);
  return [
    `# Tokens: ${model}, Claude Code ${cliVersion}`, '',
    'Total per solved task = tokens of all valid runs, failed ones included, divided by the solved runs.', '',
    formatTable(['Config', ...sides.map((side) => side.label)], configRows), '',
    '## By task (medians per run)', '',
    formatTable(['Task', 'Config', 'Solved', 'Total', 'Main', 'Subagents', 'Main calls', 'Largest context', 'Stop blocks', 'Review rounds', 'Refused calls'], taskRows),
    ...(warnings.length > 0 ? ['', '## Warnings', '', ...warnings.map((warning) => `- ${warning}`)] : []),
  ].join('\n');
}

if (require.main === module) {
  try {
    const names = process.argv.slice(2);
    if (names.length === 0) throw new Error('usage: node eval/token-table.js <campaign> [<campaign> ...]');
    console.log(renderTokenTable(buildTokenTable(names.map((name) => loadCampaign(resolveCampaignDirectory(name))))));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}

module.exports = { buildTokenTable, renderTokenTable };
