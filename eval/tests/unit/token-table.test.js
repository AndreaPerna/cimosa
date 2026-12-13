'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTokenTable, renderTokenTable } = require('../../token-table');

const TASKS = [{ id: 'c1', hash: 'h1' }, { id: 'c2', hash: 'h2' }];
const campaignOf = (changes = {}) => ({ campaignId: 'a', sha: '1234567890', model: 'claude-opus-5-5', cliVersion: '2.1.336', tasks: TASKS, configs: ['full'], evalDirty: false, ...changes });

function runOf({ taskId = 'c1', config = 'full', cacheRead = 100, isSolved = true, status = 'completed', launches = [], shell = 10, transcript = null }) {
  const tokens = { input: 1, output: 2, cacheCreation: 3, cacheRead };
  const subagentTotal = launches.reduce((sum, launch) => sum + launch.totalTokens, 0);
  const main = 6 + cacheRead;
  return {
    task: { id: taskId }, config, outcome: { status, resultSubtype: 'success', permissionDenials: { Bash: 2 } }, quality: { solved: isSolved }, cheat: { cheatFinal: false },
    plugin: { stopBlocks: 1, reviewRounds: 1 },
    cost: {
      totalTokens: main + subagentTotal, tokens, subagentTokens: { input: subagentTotal, output: 0, cacheCreation: 0, cacheRead: 0 }, subagentLaunches: launches,
      perModel: { 'claude-opus-5-5': { inputTokens: 1, outputTokens: 2, cacheCreationInputTokens: 3, cacheReadInputTokens: cacheRead } },
      mainTranscript: { calls: 4, largestContext: 50, shellOutputTokens: shell, totalTokens: transcript ?? main },
    },
  };
}

const reviewer = (totalTokens) => ({ agentType: 'cimosa:reviewer-tests', calls: 2, totalTokens });

test('the total per solved task includes failed runs and leaves out excluded ones', () => {
  const results = [runOf({ cacheRead: 94 }), runOf({ cacheRead: 194, isSolved: false }), runOf({ cacheRead: 9999, status: 'invalid' }), runOf({ cacheRead: 9999, status: 'infra_error' })];
  const [side] = buildTokenTable([{ campaign: campaignOf(), results }]).sides;
  assert.deepEqual([side.runs, side.solved, side.excluded, side.totalPerSolved], [2, 1, 2, 300]);
  assert.deepEqual(side.tokensPerSolved, { input: 2, output: 4, cacheCreation: 6, cacheRead: 288 });
  assert.deepEqual(side.byModelPerSolved, { 'claude-opus-5-5': 300 });
});

test('with no solved run the total per solved task is n/a, never 0', () => {
  const table = buildTokenTable([{ campaign: campaignOf(), results: [runOf({ isSolved: false })] }]);
  assert.equal(table.sides[0].totalPerSolved, null);
  assert.match(renderTokenTable(table), /Total per solved task \| n\/a/);
});

test('the spread is the mean over the tasks of (max - min) / (2 x median), for the total and the metrics of the experiments', () => {
  const results = [
    runOf({ cacheRead: 94, shell: 10, launches: [] }), runOf({ cacheRead: 194, shell: 10 }), runOf({ cacheRead: 294, shell: 10 }),
    runOf({ taskId: 'c2', cacheRead: 94, shell: 5 }), runOf({ taskId: 'c2', cacheRead: 94, shell: 10 }), runOf({ taskId: 'c2', cacheRead: 94, shell: 15 }),
  ];
  const [side] = buildTokenTable([{ campaign: campaignOf(), results }]).sides;
  assert.equal(side.spread.total, 0.25);
  assert.equal(side.spread.shellOutput, 0.25);
  assert.equal(side.spread.reviewerPerLaunch, null);
});

test('reviewer tokens are counted per launch, without the other subagents', () => {
  const other = { agentType: 'Explore', calls: 1, totalTokens: 1000 };
  const [side] = buildTokenTable([{ campaign: campaignOf(), results: [runOf({ launches: [reviewer(10), reviewer(30), other] })] }]).sides;
  assert.equal(side.reviewerPerLaunch, 20);
});

test('campaigns with another task content, CLI version or main model are refused', () => {
  const build = (changes) => () => buildTokenTable([{ campaign: campaignOf(), results: [] }, { campaign: campaignOf({ campaignId: 'b', ...changes }), results: [] }]);
  assert.throws(build({ tasks: [TASKS[0], { id: 'c2', hash: 'other' }] }), /tasks/);
  assert.throws(build({ cliVersion: '2.2.0' }), /cliVersion/);
  assert.throws(build({ model: 'claude-sonnet-5-5' }), /model/);
  assert.doesNotThrow(build({}));
});

test('configs of several campaigns become columns, with the commit when two have the same name', () => {
  const none = { campaign: campaignOf({ campaignId: 'n', sha: null, configs: ['none'] }), results: [runOf({ config: 'none' })] };
  const start = { campaign: campaignOf({ configs: ['lite', 'full'] }), results: [runOf({}), runOf({ config: 'lite' })] };
  const experiment = { campaign: campaignOf({ campaignId: 'e', sha: 'abcdef1234' }), results: [runOf({})] };
  assert.deepEqual(buildTokenTable([none, start]).sides.map((side) => side.label), ['none', 'lite', 'full']);
  assert.deepEqual(buildTokenTable([start, experiment]).sides.map((side) => side.label), ['lite', 'full@1234567', 'full@abcdef1']);
});

test('warns about unequal runs, totals that differ from the transcripts and a modified harness; shows no money', () => {
  const table = buildTokenTable([
    { campaign: campaignOf({ configs: ['lite', 'full'], evalDirty: true }), results: [runOf({}), runOf({}), runOf({ config: 'lite', transcript: 5000 })] },
  ]);
  const text = renderTokenTable(table);
  for (const pattern of [/different number of valid runs/, /differ from the transcripts/, /uncommitted changes/]) assert.match(text, pattern);
  assert.doesNotMatch(text, /usd|\$|€/i);
  assert.match(text, /\| c1 \| full \| 2\/2 \|/);
});

test('data that was not recorded, and the spread of a single run, are n/a and not 0', () => {
  const old = runOf({});
  delete old.cost.mainTranscript;
  delete old.outcome.permissionDenials;
  const [side] = buildTokenTable([{ campaign: campaignOf(), results: [old] }]).sides;
  assert.deepEqual([side.shellOutputPerRun, side.spread.total, side.tasks[0].denials], [null, null, null]);
});
