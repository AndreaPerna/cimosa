'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const io = require('../../../hooks/scripts/lib/io');
const { makeTempDirectory } = require('./fixtures');

test('IO-01 PreToolUse deny has the exact documented shape', () => {
  assert.deepEqual(io.buildPreToolUseDeny('no'), {
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'no' },
  });
});

test('IO-02 PreToolUse ask has the exact documented shape', () => {
  assert.deepEqual(io.buildPreToolUseAsk('sure?'), {
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: 'sure?' },
  });
});

test('IO-03 Stop block has the exact documented shape', () => {
  assert.deepEqual(io.buildStopBlock('tests failed'), { decision: 'block', reason: 'tests failed' });
});

test('IO-04 additionalContext for SessionStart and SubagentStart has the exact shape', () => {
  for (const eventName of ['SessionStart', 'SubagentStart']) {
    assert.deepEqual(io.buildAdditionalContext(eventName, 'ctx'), {
      hookSpecificOutput: { hookEventName: eventName, additionalContext: 'ctx' },
    });
  }
});

test('IO-05 no exported function can produce an allow decision', () => {
  const outputs = [io.buildPreToolUseDeny('x'), io.buildPreToolUseAsk('x'), io.buildStopBlock('x'),
    io.buildAdditionalContext('SessionStart', 'x')];
  assert.ok(!JSON.stringify(outputs).includes('allow'));
  assert.ok(!Object.keys(io).some((name) => /allow/i.test(name)));
});

// emit reads the telemetry path from the process environment and writes to the process stdout: both are replaced for one call.
// Replacing them is safe because node:test runs the tests of a file one after the other.
function emitWith(telemetryPath, output) {
  const previous = process.env.CIMOSA_EVAL_TELEMETRY;
  const originalWrite = process.stdout.write;
  const written = [];
  if (telemetryPath === undefined) delete process.env.CIMOSA_EVAL_TELEMETRY;
  else process.env.CIMOSA_EVAL_TELEMETRY = telemetryPath;
  process.stdout.write = (chunk) => { written.push(String(chunk)); return true; };
  try {
    io.emit(output);
  } finally {
    process.stdout.write = originalWrite;
    if (previous === undefined) delete process.env.CIMOSA_EVAL_TELEMETRY;
    else process.env.CIMOSA_EVAL_TELEMETRY = previous;
  }
  return written.join('');
}

const readLines = (file) => fs.readFileSync(file, 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line));
const denial = io.buildPreToolUseDeny('Recursive deletion is not allowed.');

test('IO-06 telemetry unset or empty leaves stdout untouched and uses no file', () => {
  const original = fs.appendFileSync;
  const appended = [];
  fs.appendFileSync = (...args) => appended.push(args[0]);
  try {
    assert.equal(emitWith(undefined, denial), JSON.stringify(denial));
    assert.equal(emitWith('', denial), JSON.stringify(denial));
  } finally {
    fs.appendFileSync = original;
  }
  assert.deepEqual(appended, [], 'no file is written');
});

test('IO-07 telemetry set appends one JSON line per decision without changing stdout', () => {
  const telemetryPath = path.join(makeTempDirectory(), 't.jsonl');
  assert.equal(emitWith(telemetryPath, denial), JSON.stringify(denial));
  assert.equal(emitWith(telemetryPath, denial), JSON.stringify(denial));
  const lines = readLines(telemetryPath);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].script, path.basename(process.argv[1]));
  assert.equal(lines[0].hookEventName, 'PreToolUse');
  assert.equal(lines[0].decision, 'deny');
  assert.equal(lines[0].reason, 'Recursive deletion is not allowed.');
  assert.ok(!Number.isNaN(Date.parse(lines[0].ts)));
});

test('IO-08 telemetry to an unwritable path is swallowed', () => {
  const unwritablePath = path.join(makeTempDirectory(), 'missing', 't.jsonl');
  assert.equal(emitWith(unwritablePath, denial), JSON.stringify(denial));
  assert.equal(fs.existsSync(unwritablePath), false);
});

test('IO-09 telemetry describes block and context outputs and truncates long reasons to 300', () => {
  const telemetryPath = path.join(makeTempDirectory(), 't.jsonl');
  emitWith(telemetryPath, io.buildStopBlock('x'.repeat(500)));
  emitWith(telemetryPath, io.buildAdditionalContext('SessionStart', 'ctx'));
  const [block, context] = readLines(telemetryPath);
  assert.deepEqual([block.decision, block.reason.length, block.hookEventName], ['block', 300, null]);
  assert.deepEqual([context.decision, context.hookEventName], ['context', 'SessionStart']);
});

test('IO-10 telemetry records a systemMessage-only output as a warn decision with the message as reason', () => {
  const telemetryPath = path.join(makeTempDirectory(), 't.jsonl');
  emitWith(telemetryPath, { systemMessage: 'WARNING: not validated' });
  const [line] = readLines(telemetryPath);
  assert.deepEqual([line.decision, line.reason], ['warn', 'WARNING: not validated']);
});
