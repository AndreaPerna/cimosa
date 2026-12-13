'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readSessions, summarizeGroup, formatGroup } = require('../../session-usage');

const at = (minute) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
const call = (id, minute, { input = 0, cacheRead = 0, cacheCreation = 0, output = 0 }, content = []) => ({
  type: 'assistant', timestamp: at(minute),
  message: { id, model: 'claude-test', content, usage: { input_tokens: input, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: cacheCreation, output_tokens: output } },
});
const human = (minute, content = 'secret request') => ({ type: 'user', timestamp: at(minute), origin: { kind: 'human' }, message: { content } });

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
