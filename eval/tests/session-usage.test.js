'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { analyzeSession, summarizeReviewRounds, readSessions, summarizeGroup, formatGroup, summarizeMainTranscripts } = require('../session-usage');

const at = (minute) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
const call = (id, minute, { input = 0, cacheRead = 0, cacheCreation = 0, output = 0 }, content = []) => ({
  type: 'assistant', timestamp: at(minute),
  message: { id, model: 'claude-test', content, usage: { input_tokens: input, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: cacheCreation, output_tokens: output } },
});
const human = (minute, content = 'secret request') => ({ type: 'user', timestamp: at(minute), origin: { kind: 'human' }, message: { content } });
const feedback = (minute, reason) => ({ type: 'user', timestamp: at(minute), isMeta: true, message: { content: `Stop hook feedback:\n${reason}` } });
const use = (id, name, input = {}) => ({ type: 'tool_use', id, name, input });
const toolResult = (minute, id, content) => ({ type: 'user', timestamp: at(minute), message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } });
const sum = (record) => Object.values(record).reduce((total, value) => total + value, 0);
const totalOf = (usage) => sum(usage.tokens);

test('a message written several times counts once, with its last usage', () => {
  const usage = analyzeSession([human(0), call('m1', 1, { cacheCreation: 100, output: 1 }), call('m1', 1, { cacheCreation: 100, output: 20 })]);
  assert.equal(usage.calls, 1);
  assert.deepEqual(usage.tokens, { input: 0, output: 20, cacheRead: 0, cacheCreation: 100 });
});

test('calls copied into a forked session are not counted again', () => {
  const seen = new Set();
  const events = [human(0), call('m1', 1, { cacheCreation: 100 })];
  analyzeSession(events, seen);
  const fork = analyzeSession([...events, human(2), call('m2', 3, { cacheRead: 100, cacheCreation: 10 })], seen);
  assert.equal(fork.calls, 1);
  assert.equal(totalOf(fork), 110);
});

test('content is charged again in every later call, and phases and content both add up to the total', () => {
  const usage = analyzeSession([
    human(0),
    call('m1', 1, { cacheCreation: 1000, output: 50 }, [use('t1', 'Read'), use('t2', 'Bash')]),
    toolResult(2, 't1', 'x'.repeat(300)),
    toolResult(2, 't2', 'y'.repeat(100)),
    call('m2', 3, { cacheRead: 1000, cacheCreation: 450, output: 10 }),
    human(4),
    call('m3', 5, { cacheRead: 1450, cacheCreation: 10 }),
  ]);
  assert.equal(usage.content.startup, 3000);
  assert.equal(usage.content['file reads'], 600);
  assert.equal(usage.content['shell output'], 200);
  assert.equal(Math.round(sum(usage.content)), totalOf(usage));
  assert.equal(sum(usage.phases), totalOf(usage));
  assert.equal(usage.largestContext, 1460);
});

test('calls after a Stop block or a reviewer launch have their own phase until the next prompt', () => {
  const usage = analyzeSession([
    human(0), call('m1', 1, { input: 1 }),
    feedback(2, 'The test command failed (x).'), call('m2', 3, { input: 10 }),
    feedback(4, 'No verdict for the current diff from: x'), call('m3', 5, { input: 100 }),
    call('m4', 6, { input: 1000 }, [use('a', 'Agent', { subagent_type: 'cimosa:reviewer-tests' })]), call('m5', 7, { input: 10000 }),
    human(8), call('m6', 9, { input: 100000 }),
  ]);
  assert.deepEqual(usage.phases, { work: 100001, 'stop block: commandFailed': 10, 'stop block: noVerdict': 100, review: 11000 });
});

test('context written again is measured apart, after a pause over one hour or otherwise', () => {
  const usage = analyzeSession([
    human(0), call('m1', 1, { cacheCreation: 1000 }),
    human(2), call('m2', 3, { cacheRead: 400, cacheCreation: 610 }),
    human(90), call('m3', 91, { cacheCreation: 1020 }),
  ]);
  assert.deepEqual(usage.rewritten, { afterPause: 1010, other: 600 });
});

test('after a compaction the old content is no longer charged', () => {
  const usage = analyzeSession([
    human(0), call('m1', 1, { cacheCreation: 100 }, [use('t1', 'Read')]), toolResult(2, 't1', 'x'.repeat(50)),
    call('m2', 3, { cacheRead: 100, cacheCreation: 900 }),
    { type: 'system', subtype: 'compact_boundary', timestamp: at(4) },
    call('m3', 5, { cacheCreation: 150 }),
  ]);
  assert.equal(usage.content['file reads'], 900);
  assert.equal(usage.content['compaction summary'], 50);
  assert.equal(usage.content.startup, 300);
});

test('a run is summarized from its main transcripts only', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-usage-'));
  const events = [human(0), call('m1', 1, { cacheCreation: 1000 }, [use('t1', 'Bash')]), toolResult(2, 't1', 'y'), call('m2', 3, { cacheRead: 1000, cacheCreation: 50, output: 5 })];
  fs.writeFileSync(path.join(root, 's.jsonl'), events.map((event) => JSON.stringify(event)).join(String.fromCharCode(10)));
  fs.mkdirSync(path.join(root, 's', 'subagents'), { recursive: true });
  fs.writeFileSync(path.join(root, 's', 'subagents', 'agent-a.jsonl'), JSON.stringify(call('x', 2, { input: 7 })));
  assert.deepEqual(summarizeMainTranscripts(root), { calls: 2, largestContext: 1050, shellOutputTokens: 50, totalTokens: 2055 });
  assert.equal(summarizeMainTranscripts(path.join(root, 'missing')), null);
});

test('review rounds: launches that only repeat a PASS after another reviewer failed, and those in turns without a commit', () => {
  const reviewer = (role, minute, verdict, tokens) => ({ agentType: `cimosa:${role}`, startedAt: at(minute), verdict, total: tokens });
  const launches = [
    reviewer('anti-cheat-judge', 10, 'PASS', 1), reviewer('reviewer-correctness', 10, 'FAIL', 10), reviewer('reviewer-tests', 10, 'PASS', 100),
    reviewer('anti-cheat-judge', 20, 'PASS', 1000), reviewer('reviewer-correctness', 20, 'PASS', 10000), reviewer('reviewer-tests', 20, 'FAIL', 100000),
  ];
  const turns = [{ startedAt: at(0), hasCommit: false }, { startedAt: at(15), hasCommit: true }];
  assert.deepEqual(summarizeReviewRounds(launches, turns), { rounds: 2, failedRounds: 2, newFailAfterPass: 1, total: 111111, repeatedPass: 101000, withoutCommit: 111 });
});

test('reads sessions and subagents from disk and prints numbers only', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-usage-'));
  const write = (file, events) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), events.map((event) => JSON.stringify(event)).join('\n'));
  };
  const start = { type: 'attachment', attachment: { type: 'hook_additional_context', content: ['cimosa plugin active, level: full.'] } };
  write('private-project/s1.jsonl', [start, human(0), call('m1', 1, { cacheCreation: 100 })]);
  write('private-project/s1/subagents/agent-a.jsonl', [call('s1', 2, { input: 7 }, [{ type: 'text', text: 'CIMOSA-VERDICT: PASS' }])]);
  fs.writeFileSync(path.join(root, 'private-project/s1/subagents/agent-a.meta.json'), JSON.stringify({ agentType: 'cimosa:reviewer-tests' }));
  write('private-project/s2.jsonl', [human(0), call('m2', 1, { cacheCreation: 100 })]);
  const sessions = readSessions(root);
  assert.deepEqual(sessions.map((session) => session.group), ['full']);
  const summary = summarizeGroup(sessions);
  assert.equal(summary.total, 107);
  assert.equal(summary.review.total, 7);
  const text = formatGroup('full', summary);
  assert.doesNotMatch(text, /private-project|secret/);
  assert.match(text, /107/);
});
