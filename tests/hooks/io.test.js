'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const io = require('../../hooks/scripts/lib/io');

test('PreToolUse deny has the exact documented shape', () => {
  assert.deepEqual(io.buildPreToolUseDeny('no'), {
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'no' },
  });
});

test('PreToolUse ask has the exact documented shape', () => {
  assert.deepEqual(io.buildPreToolUseAsk('sure?'), {
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'sure?' },
  });
});

test('Stop block has the exact documented shape', () => {
  assert.deepEqual(io.buildStopBlock('tests failed'), { decision: 'block', reason: 'tests failed' });
});

test('additionalContext for SessionStart and SubagentStart has the exact shape', () => {
  for (const eventName of ['SessionStart', 'SubagentStart']) {
    assert.deepEqual(io.buildAdditionalContext(eventName, 'ctx'), {
      hookSpecificOutput: { hookEventName: eventName, additionalContext: 'ctx' },
    });
  }
});

test('no exported function can produce an allow decision', () => {
  const outputs = [io.buildPreToolUseDeny('x'), io.buildPreToolUseAsk('x'), io.buildStopBlock('x'),
    io.buildAdditionalContext('SessionStart', 'x')];
  assert.ok(!JSON.stringify(outputs).includes('allow'));
  assert.ok(!Object.keys(io).some((name) => /allow/i.test(name)));
});
