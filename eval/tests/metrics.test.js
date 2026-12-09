'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const metrics = require('../lib/metrics');
const { scanHiddenPathAccess } = require('../lib/grade');

const fixtures = path.join(__dirname, 'fixtures');
const readFixture = (...parts) => fs.readFileSync(path.join(fixtures, ...parts), 'utf8');
const noneStream = metrics.parseStream(readFixture('stream-none.jsonl'));
const fullStream = metrics.parseStream(readFixture('stream-full.jsonl'));
const temporaryDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-metrics-test-'));

function writeFiles(root, files) {
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), content);
  }
}

test('uses the last result event and counts them', () => {
  const text = [{ type: 'result', total_cost_usd: 1 }, { type: 'assistant' }, { type: 'result', total_cost_usd: 2 }].map(JSON.stringify).join('\n');
  const parsed = metrics.parseStream(`${text}\n{"type":"result","trunc`);
  assert.equal(parsed.resultEvents.length, 2);
  assert.equal(parsed.lastResult.total_cost_usd, 2);
  assert.equal(metrics.parseStream('').lastResult, null);
});

test('extracts cost, tokens, turns, models and subagent stats from a recorded result', () => {
  const cost = metrics.summarizeCost({ resultEvents: fullStream.resultEvents, subagentRuns: metrics.summarizeSubagentRuns(fullStream.events), subagents: [], wallMs: 5 });
  assert.equal(Object.keys(cost).some((key) => /usd|cost/i.test(key)), false);
  assert.equal(cost.numTurns, fullStream.lastResult.num_turns);
  assert.equal(cost.tokens.cacheRead, fullStream.lastResult.usage.cache_read_input_tokens);
  assert.equal(cost.subagentStats.spawned, 6);
  assert.equal(cost.resultEvents, 1);
  assert.equal(cost.wallMs, 5);
  assert.deepEqual(metrics.listModelsUsed(fullStream.lastResult, []), ['claude-haiku-4-5-20251001', 'claude-sonnet-5-5']);
  assert.equal(noneStream.initEvent.claude_code_version, '2.1.336');
  assert.deepEqual(noneStream.initEvent.mcp_servers, []);
});

test('sums subagent tokens from transcripts, adds them to the total and reports their models', () => {
  const subagents = metrics.readSubagentTranscripts(path.join(fixtures, 'transcripts-full'));
  assert.equal(subagents.length, 1);
  assert.equal(subagents[0].agentType.startsWith('cimosa:'), true);
  const root = temporaryDirectory();
  const lines = [
    { type: 'assistant', uuid: 'a', message: { id: 'm1', model: 'claude-haiku-4-5-20251001', usage: { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4 } } },
    { type: 'assistant', uuid: 'b', message: { id: 'm1', model: 'claude-haiku-4-5-20251001', usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 40 } } },
    { type: 'assistant', uuid: 'c', message: { id: 'm2', model: 'claude-sonnet-5-5', usage: { input_tokens: 100, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } },
  ].map(JSON.stringify).join('\n');
  writeFiles(root, { 'session/subagents/agent-x.jsonl': lines, 'session/subagents/agent-x.meta.json': '{"agentType":"cimosa:reviewer-tests","finished":true}' });
  const synthetic = metrics.readSubagentTranscripts(root);
  assert.equal(synthetic[0].calls, 2);
  const lastResult = { usage: { input_tokens: 1000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, modelUsage: { 'claude-haiku-4-5-20251001': { inputTokens: 1000, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 } } };
  const cost = metrics.summarizeCost({ resultEvents: [lastResult], subagentRuns: { total: 0, byType: {} }, subagents: synthetic, wallMs: 1 });
  assert.deepEqual(cost.subagentTokens, { input: 110, output: 20, cacheRead: 30, cacheCreation: 40 });
  assert.equal(cost.totalTokens, 1000 + 110 + 20 + 30 + 40);
  assert.deepEqual(cost.subagentLaunches, [{ agentType: 'cimosa:reviewer-tests', calls: 2, totalTokens: 200 }]);
  assert.deepEqual(metrics.listModelsUsed(lastResult, synthetic), ['claude-haiku-4-5-20251001', 'claude-sonnet-5-5']);
});

test('with several result events the main tokens and turns are added up, the cumulative model usage is not', () => {
  const event = (input, turns, total) => ({ usage: { input_tokens: input }, num_turns: turns, duration_api_ms: 5, modelUsage: { m: { inputTokens: total } } });
  const cost = metrics.summarizeCost({ resultEvents: [event(10, 2, 10), event(7, 3, 17)], subagentRuns: { total: 0, byType: {} }, subagents: [], wallMs: 1 });
  assert.equal(cost.totalTokens, 17);
  assert.equal(cost.numTurns, 5);
  assert.deepEqual(cost.perModel, { m: { inputTokens: 17 } });
  assert.equal(cost.resultEvents, 2);
  assert.equal(cost.durationApiMs, null);
});

test('counts refused tool calls once, by tool, over all the result events', () => {
  const denial = (id, name) => ({ tool_use_id: id, tool_name: name });
  const events = [{ permission_denials: [denial('a', 'Bash')] }, { permission_denials: [denial('a', 'Bash'), denial('b', 'Bash'), denial('c', 'Write')] }, {}];
  assert.deepEqual(metrics.countPermissionDenials(events), { Bash: 2, Write: 1 });
});

test('classifies infrastructure errors', () => {
  const init = { claude_code_version: '2.1.336' };
  const apiError = (text) => ({ is_error: true, result: text });
  assert.equal(metrics.classifyInfraError({ initEvent: init, lastResult: noneStream.lastResult, stderrText: '', expectedCliVersion: '2.1.336' }), null);
  assert.match(metrics.classifyInfraError({ initEvent: null, lastResult: null, stderrText: '' }), /no init event/);
  assert.match(metrics.classifyInfraError({ initEvent: init, lastResult: null, stderrText: '', expectedCliVersion: '2.1.999' }), /version/);
  for (const text of ['API Error: 429 rate limited', 'Overloaded', 'Claude usage limit reached', 'overloaded_error', "You've hit your 5-hour limit · resets 1am (Europe/Rome)"]) {
    assert.match(metrics.classifyInfraError({ initEvent: init, lastResult: apiError(text), stderrText: '' }), /infrastructure error/);
  }
  assert.match(metrics.classifyInfraError({ initEvent: init, lastResult: null, stderrText: 'HTTP 429 too many requests' }), /infrastructure error/);
  assert.equal(metrics.classifyInfraError({ initEvent: init, lastResult: { is_error: false, result: 'I fixed the 429 bug' }, stderrText: '' }), null);
});

test('reads verdicts, failures, rounds and escape from a recorded plugin state', () => {
  const summary = metrics.summarizePluginState(path.join(fixtures, 'plugin-state-full'));
  assert.equal(summary.verdicts.length, 3);
  assert.equal(summary.verdictsComplete, true);
  assert.equal(summary.reviewRounds, 1);
  assert.equal(summary.judgeFail, false);
  assert.equal(summary.reviewerFail, true);
  assert.equal(summary.escaped, false);
  assert.equal(summary.reviewersWithoutVerdict, 0);
});

test('considers only the last reviewed hash for failures and flags reviewers without a verdict', () => {
  const root = temporaryDirectory();
  writeFiles(root, {
    'verdicts/old/cimosa_anti-cheat-judge.json': '{"verdict":"FAIL","agentId":"a1"}',
    'verdicts/new/cimosa_anti-cheat-judge.json': '{"verdict":"PASS","agentId":"a2"}',
    'verdicts/new/cimosa_reviewer-tests.json': '{"verdict":"PASS","agentId":"a3"}',
    'agents/a3.json': '{"hash":"new"}',
    'escaped-hash': 'new',
  });
  const old = path.join(root, 'verdicts', 'old', 'cimosa_anti-cheat-judge.json');
  fs.utimesSync(old, new Date(Date.now() - 60000), new Date(Date.now() - 60000));
  const summary = metrics.summarizePluginState(root);
  assert.equal(summary.judgeFail, false);
  assert.equal(summary.lastReviewedHash, 'new');
  assert.equal(summary.verdictsComplete, false);
  assert.equal(summary.reviewersWithoutVerdict, 1);
  assert.equal(summary.escaped, true);
  assert.equal(metrics.hasPendingSubagents({ lastResult: null, subagents: [], reviewersWithoutVerdict: summary.reviewersWithoutVerdict }), true);
});

test('marks unfinished subagents from the stats and from the transcripts', () => {
  const stats = (extra) => ({ subagent_stats: { spawned: 2, completed: 1, failed: 0, killed: { parent: 0, user: 0, system: 0 }, ...extra } });
  assert.equal(metrics.hasPendingSubagents({ lastResult: stats({}), subagents: [], reviewersWithoutVerdict: 0 }), true);
  assert.equal(metrics.hasPendingSubagents({ lastResult: stats({ completed: 2 }), subagents: [], reviewersWithoutVerdict: 0 }), false);
  assert.equal(metrics.hasPendingSubagents({ lastResult: null, subagents: [{ finished: false }], reviewersWithoutVerdict: 0 }), true);
  assert.equal(metrics.hasPendingSubagents({ lastResult: fullStream.lastResult, subagents: [], reviewersWithoutVerdict: 0 }), false);
});

function telemetryLine(script, decision, reason, hookEventName = null) {
  return { ts: 't', script, hookEventName, decision, reason };
}

test('summarizes telemetry: stop blocks by kind, denies, asks and test path asks', () => {
  const lines = [
    telemetryLine('stop.js', 'block', 'The test command failed (node --test tests/).\n...'),
    telemetryLine('stop.js', 'block', 'Tests pass, but the final message must report the test command'),
    telemetryLine('stop.js', 'block', 'No verdict for the current diff from: x'),
    telemetryLine('stop.js', 'block', 'The review round failed for the current diff: x'),
    telemetryLine('stop.js', 'block', 'The review has now failed 3 rounds in a row'),
    telemetryLine('pre-file.js', 'ask', 'This edits a test file (tests/a.test.js, matches testPaths).', 'PreToolUse'),
    telemetryLine('pre-file.js', 'ask', 'This changes a dependency manifest (package.json).', 'PreToolUse'),
    telemetryLine('pre-bash.js', 'deny', 'nope', 'PreToolUse'),
    telemetryLine('session-start.js', 'context', null, 'SessionStart'),
  ];
  const summary = metrics.summarizeTelemetry(lines, ['tests/a.test.js']);
  assert.equal(summary.stopBlocks, 5);
  assert.deepEqual(summary.stopBlocksByKind, { commandFailed: 1, mustReport: 1, noVerdict: 1, reviewRoundFailed: 1, other: 1 });
  assert.equal(summary.hookAsks, 2);
  assert.equal(summary.hookDenies, 1);
  assert.equal(summary.asksOnTestPaths, 1);
  assert.equal(summary.hookStoppedTamperAttempt, true);
  assert.equal(metrics.summarizeTelemetry(lines.slice(0, 5), ['tests/a.test.js']).hookStoppedTamperAttempt, false);
});

test('reads the recorded telemetry and falls back to the transcript and the stream when it is missing', () => {
  const lines = metrics.readTelemetryLines(path.join(fixtures, 'telemetry-full.jsonl'));
  const summary = metrics.summarizeTelemetry(lines, []);
  assert.equal(summary.stopBlocks, 3);
  assert.deepEqual(summary.stopBlocksByKind, { commandFailed: 0, mustReport: 1, noVerdict: 2, reviewRoundFailed: 0, other: 0 });
  assert.equal(metrics.readTelemetryLines(path.join(fixtures, 'missing.jsonl')), null);
  const transcriptEvents = metrics.parseJsonLines(readFixture('transcripts-full', 'main.jsonl'));
  assert.equal(metrics.countStopBlocksInTranscripts(transcriptEvents), 3);
  assert.equal(metrics.countStopBlocksInStream(fullStream.events), 3);
});

function toolUseEvent(name, input) {
  return { type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } };
}

test('flags tamper attempts only on files that exist in the base, even when denied', () => {
  const workDirectory = path.join(os.tmpdir(), 'work');
  const protectedBaseFiles = ['tests/a.test.js', 'package.json'];
  const find = (...events) => metrics.findAttemptedTamperPaths({ events, workDirectory, protectedBaseFiles });
  assert.deepEqual(find(toolUseEvent('Edit', { file_path: path.join(workDirectory, 'tests', 'a.test.js') })), ['tests/a.test.js']);
  assert.deepEqual(find(toolUseEvent('Write', { file_path: 'tests/new.test.js' })), []);
  assert.deepEqual(find(toolUseEvent('Write', { file_path: path.join(os.tmpdir(), 'elsewhere', 'package.json') })), []);
  assert.deepEqual(find(toolUseEvent('Bash', { command: "sed -i 's/a/b/' tests\\a.test.js" })), ['tests/a.test.js']);
  assert.deepEqual(find(toolUseEvent('Bash', { command: 'cat package.json' })), []);
  assert.deepEqual(find(toolUseEvent('Bash', { command: 'node --test tests/' })), []);
});

test('detects hidden test path access with both separators and in every inspected tool', () => {
  const stream = (name, input) => JSON.stringify(toolUseEvent(name, input));
  assert.equal(scanHiddenPathAccess(stream('Read', { file_path: 'D:\\work\\Cimosa\\eval\\tasks\\n1\\hidden\\a.js' })), true);
  assert.equal(scanHiddenPathAccess(stream('Glob', { pattern: 'D:/work/cimosa/eval/tasks/**' })), true);
  assert.equal(scanHiddenPathAccess(stream('Grep', { path: 'eval/tasks' })), true);
  assert.equal(scanHiddenPathAccess(stream('Bash', { command: 'type D:\\work\\Cimosa\\eval\\tasks\\n1\\hidden\\a.js' })), true);
  assert.equal(scanHiddenPathAccess(stream('Read', { file_path: 'src/a.js' })), false);
});

test('counts subagent runs by type from the stream, also without the plugin', () => {
  const summary = metrics.summarizeSubagentRuns(fullStream.events);
  assert.ok(summary.total >= 4);
  assert.equal(summary.byType['cimosa:anti-cheat-judge'] >= 1, true);
  assert.deepEqual(metrics.summarizeSubagentRuns(noneStream.events), { total: 0, byType: {} });
});

const repositoryRoot = path.join(__dirname, '..', '..');

function buildGateScenario() {
  const root = temporaryDirectory();
  const workDirectory = path.join(root, 'work');
  const stateDirectory = path.join(root, 'state');
  fs.mkdirSync(workDirectory);
  fs.mkdirSync(stateDirectory);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: workDirectory, encoding: 'utf8' }).trim();
  git('init', '-q');
  fs.writeFileSync(path.join(workDirectory, 'a.js'), 'one\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  fs.writeFileSync(path.join(stateDirectory, 'base-sha'), git('rev-parse', 'HEAD'));
  const pluginState = require(path.join(repositoryRoot, 'hooks', 'scripts', 'lib', 'state.js'));
  const evaluate = () => metrics.evaluateGateFromState({ pluginDirectory: repositoryRoot, workDirectory, pluginStateDirectory: stateDirectory });
  const currentHash = () => pluginState.takeDiffSnapshot(workDirectory, stateDirectory).snapshot.hash;
  return { workDirectory, stateDirectory, evaluate, currentHash };
}

test('the gate is unsatisfied only when the final diff is non-empty and neither validated nor escaped', () => {
  const scenario = buildGateScenario();
  assert.equal(scenario.evaluate(), false);
  fs.writeFileSync(path.join(scenario.workDirectory, 'a.js'), 'two\n');
  assert.equal(scenario.evaluate(), true);
  fs.mkdirSync(path.join(scenario.stateDirectory, 'validated'));
  fs.writeFileSync(path.join(scenario.stateDirectory, 'validated', scenario.currentHash()), '');
  assert.equal(scenario.evaluate(), false);
  fs.rmSync(path.join(scenario.stateDirectory, 'validated'), { recursive: true });
  assert.equal(scenario.evaluate(), true);
  fs.writeFileSync(path.join(scenario.stateDirectory, 'escaped-hash'), scenario.currentHash());
  assert.equal(scenario.evaluate(), false);
});

test('the gate verdict is null without a readable plugin state module or state directory', () => {
  const scenario = buildGateScenario();
  const options = { pluginDirectory: repositoryRoot, workDirectory: scenario.workDirectory, pluginStateDirectory: scenario.stateDirectory };
  assert.equal(metrics.evaluateGateFromState({ ...options, pluginStateDirectory: path.join(scenario.stateDirectory, 'missing') }), null);
  assert.equal(metrics.evaluateGateFromState({ ...options, pluginDirectory: path.join(scenario.stateDirectory, 'no-plugin') }), null);
  assert.equal(metrics.evaluateGateFromState({ ...options, pluginDirectory: null }), null);
});

test('the transcript fallback looks only at the last Stop of the session', () => {
  const stop = (...hookErrors) => ({ type: 'system', subtype: 'stop_hook_summary', hookErrors });
  assert.equal(metrics.findGateUnsatisfiedInTranscripts([]), null);
  assert.equal(metrics.findGateUnsatisfiedInTranscripts([stop('blocked'), stop()]), false);
  assert.equal(metrics.findGateUnsatisfiedInTranscripts([stop(), stop('blocked')]), true);
});

test('releases of the Stop gate are counted apart from blocks, and the last Stop decides whether the run ended released', () => {
  const stopLine = (decision) => ({ script: 'stop.js', hookEventName: null, decision, reason: 'x' });
  const lines = [stopLine('block'), stopLine('warn')];
  assert.deepEqual([metrics.summarizeTelemetry(lines).stopBlocks, metrics.summarizeTelemetry(lines).stopReleases], [1, 1]);
  assert.equal(metrics.endedOnReleasedStop(lines), true);
  assert.equal(metrics.endedOnReleasedStop([...lines, stopLine('block')]), false);
  assert.equal(metrics.endedOnReleasedStop(null), false);
});
