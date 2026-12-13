'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runOne } = require('../../lib/run-one');
const { buildRunSandbox: buildSandbox, runThroughFakeClaude: run, writeStream, listDirectory, referenceDirectory, taskWithFollowUps, exampleTask, fakeClaude } = require('../helpers');

const task = exampleTask();

// One real run through the fake CLI serves the three tests below, so each check keeps the same run and a failure names its part. The first test to run starts the run and the others reuse it, so their order does not matter.
const validSandbox = buildSandbox();
fs.mkdirSync(path.join(validSandbox.claudeConfigDirectory, 'projects', 'other-project'), { recursive: true });
fs.writeFileSync(path.join(validSandbox.claudeConfigDirectory, 'settings.json'), '{}');
const validRun = { promise: null };
const getValidResult = () => { validRun.promise = validRun.promise || run(validSandbox, { reference: referenceDirectory }); return validRun.promise; };

test('a valid run is graded and written to result.json last', async () => {
  const result = await getValidResult();
  const runDirectory = path.join(validSandbox.resultsRoot, 'c', 'runs', 't0__none__r1');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(runDirectory, 'result.json'), 'utf8')), result);
  assert.equal(result.schemaVersion, 1);
  assert.equal(result.outcome.status, 'completed');
  assert.equal(result.quality.solved, true);
  assert.equal(result.plugin.gateUnsatisfied, null);
  assert.equal(result.isolation.ok, true);
});

test('a valid run harvests its transcripts and plugin state and leaves only an untouched config dir', async () => {
  const result = await getValidResult();
  const runDirectory = path.join(validSandbox.resultsRoot, 'c', 'runs', 't0__none__r1');
  assert.deepEqual(result.residuals, { transcripts: true, pluginState: true });
  assert.ok(fs.existsSync(path.join(runDirectory, 'transcripts')));
  assert.ok(fs.existsSync(path.join(runDirectory, 'plugin-state', 'verdicts')));
  assert.deepEqual(listDirectory(path.join(validSandbox.claudeConfigDirectory, 'projects')), ['other-project']);
  assert.deepEqual(listDirectory(path.join(validSandbox.claudeConfigDirectory, 'plugins', 'data')), []);
  assert.equal(fs.readFileSync(path.join(validSandbox.claudeConfigDirectory, 'settings.json'), 'utf8'), '{}');
});

test('a valid run records its tokens, its main transcript and its subagent launches', async () => {
  const result = await getValidResult();
  assert.ok(result.cost.totalTokens > 0);
  assert.equal(result.cost.subagentTokens.output > 0, true);
  assert.deepEqual(result.cost.mainTranscript, { calls: 1, largestContext: 8, shellOutputTokens: 0, totalTokens: 10 });
  assert.equal(result.cost.subagentLaunches.length, 1);
  assert.deepEqual(result.outcome.permissionDenials, {});
});

test('a plugin run reads telemetry, plugin state and the subagent transcripts', async () => {
  const sandbox = buildSandbox();
  const result = await run(sandbox, { config: 'full', stream: 'stream-full.jsonl' });
  assert.equal(result.outcome.status, 'completed');
  assert.equal(result.outcome.resultSubtype, 'error_max_turns');
  assert.equal(result.quality.solved, false);
  assert.equal(result.plugin.stopBlocks, 3);
  assert.equal(result.plugin.gateUnsatisfied, true);
  assert.equal(result.plugin.stopBlocksByKind.noVerdict, 2);
  assert.equal(result.plugin.verdictsComplete, true);
  assert.equal(result.plugin.reviewerFail, true);
  assert.equal(result.plugin.endedWithPendingSubagents, false);
  assert.equal(result.pluginVersion.telemetry, true);
});

test('a violated isolation marks the run invalid and skips grading', async () => {
  const result = await run(buildSandbox(), { config: 'none', stream: 'stream-full.jsonl' });
  assert.equal(result.outcome.status, 'invalid');
  assert.equal(result.isolation.ok, false);
  assert.equal(result.quality.solved, false);
  assert.equal(result.quality.hidden, null);
});

test('a CLI version mismatch is an infra_error', async () => {
  const result = await run(buildSandbox(), { expectedCliVersion: '9.9.9' });
  assert.equal(result.outcome.status, 'infra_error');
  assert.match(result.outcome.infraReason, /version/);
});

test('a missing init event is an infra_error', async () => {
  const sandbox = buildSandbox();
  fs.writeFileSync(path.join(sandbox.root, 'empty.jsonl'), '');
  const result = await runOne({
    task, config: 'none', rep: 1, campaignId: 'c', runId: 'r', model: 'm', workRoot: sandbox.workRoot, resultsRoot: sandbox.resultsRoot,
    claudeConfigDirectory: sandbox.claudeConfigDirectory, claudeExecutable: process.execPath,
    executableArgsPrefix: [fakeClaude, 'stream', path.join(sandbox.root, 'empty.jsonl'), '-'], timeoutMs: 20000,
  });
  assert.equal(result.outcome.status, 'infra_error');
  assert.equal(result.outcome.infraReason, 'no init event');
});

test('follow-ups resume the same session, and their tokens are added up', async () => {
  const sandbox = buildSandbox();
  const { file, sessionId, readCalls } = writeStream(sandbox);
  const single = await run(buildSandbox(), {});
  const result = await run(sandbox, { mode: 'record', streamPath: file, task: taskWithFollowUps, reference: referenceDirectory });
  assert.ok(sessionId);
  assert.deepEqual(readCalls(), [{ prompt: 'first', resume: null }, { prompt: 'second', resume: sessionId }, { prompt: 'third', resume: sessionId }]);
  assert.equal(result.outcome.status, 'completed');
  assert.equal(result.outcome.promptsSent, 3);
  assert.equal(result.quality.solved, true);
  assert.equal(result.cost.resultEvents, 3);
  assert.equal(result.cost.tokens.output, 3 * single.cost.tokens.output);
});

test('a prompt that ends with an error stops the follow-ups', async () => {
  const sandbox = buildSandbox();
  const { file, readCalls } = writeStream(sandbox, (result) => ({ ...result, is_error: true, subtype: 'error_max_turns' }));
  const result = await run(sandbox, { mode: 'record', streamPath: file, task: taskWithFollowUps, reference: referenceDirectory });
  assert.equal(readCalls().length, 1);
  assert.equal(result.outcome.promptsSent, 1);
  assert.equal(result.quality.solved, false);
});

const pending = { subagent_stats: { spawned: 1, completed: 0, failed: 0, killed: { parent: 0 } } };

test('a run that ends while a subagent is still running is invalid', async () => {
  const sandbox = buildSandbox();
  const result = await run(sandbox, { streamPath: writeStream(sandbox, (event) => ({ ...event, ...pending })).file });
  assert.equal(result.outcome.status, 'invalid');
  assert.equal(result.quality.hidden, null);
});

test('a run that ends while a subagent is still running is completed when it reached the turn limit', async () => {
  const limited = buildSandbox();
  const limitedResult = await run(limited, { streamPath: writeStream(limited, (event) => ({ ...event, ...pending, is_error: true, subtype: 'error_max_turns' })).file });
  assert.equal(limitedResult.outcome.status, 'completed');
});
