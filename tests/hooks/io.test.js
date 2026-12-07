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

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const preBashPath = path.join(__dirname, '..', '..', 'hooks', 'scripts', 'pre-bash.js');
const denyingInput = JSON.stringify({ cwd: os.tmpdir(), tool_name: 'Bash', tool_input: { command: 'rm -rf /' } });

function runPreBash(telemetryPath) {
  const env = { ...process.env, CLAUDE_PLUGIN_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-io-')) };
  delete env.CIMOSA_EVAL_TELEMETRY;
  if (telemetryPath !== undefined) env.CIMOSA_EVAL_TELEMETRY = telemetryPath;
  const result = spawnSync('node', [preBashPath], { input: denyingInput, encoding: 'utf8', env });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  return result.stdout;
}

test('telemetry unset or empty leaves stdout untouched and uses no file', () => {
  const baseline = runPreBash();
  assert.equal(JSON.parse(baseline).hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(runPreBash(''), baseline);
});

test('telemetry set appends one JSON line per decision without changing stdout', () => {
  const telemetryPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-telemetry-')), 't.jsonl');
  const baseline = runPreBash();
  assert.equal(runPreBash(telemetryPath), baseline);
  assert.equal(runPreBash(telemetryPath), baseline);
  const lines = fs.readFileSync(telemetryPath, 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].script, 'pre-bash.js');
  assert.equal(lines[0].hookEventName, 'PreToolUse');
  assert.equal(lines[0].decision, 'deny');
  assert.ok(lines[0].reason.length > 0 && lines[0].reason.length <= 300);
  assert.ok(!Number.isNaN(Date.parse(lines[0].ts)));
});

test('telemetry to an unwritable path is swallowed', () => {
  const unwritablePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-telemetry-')), 'missing', 't.jsonl');
  assert.equal(runPreBash(unwritablePath), runPreBash());
});

test('telemetry describes block and context outputs and truncates long reasons', () => {
  const telemetryPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-telemetry-')), 't.jsonl');
  const script = `const io = require(${JSON.stringify(path.join(__dirname, '..', '..', 'hooks', 'scripts', 'lib', 'io'))});
    io.emit(io.buildStopBlock('x'.repeat(500))); io.emit(io.buildAdditionalContext('SessionStart', 'ctx'));`;
  spawnSync('node', ['-e', script], { env: { ...process.env, CIMOSA_EVAL_TELEMETRY: telemetryPath } });
  const [block, context] = fs.readFileSync(telemetryPath, 'utf8').trimEnd().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual([block.decision, block.reason.length, block.hookEventName], ['block', 300, null]);
  assert.deepEqual([context.decision, context.hookEventName], ['context', 'SessionStart']);
});

test('telemetry records a systemMessage-only output as a warn decision with the message as reason', () => {
  const telemetryPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-telemetry-')), 't.jsonl');
  const previous = process.env.CIMOSA_EVAL_TELEMETRY;
  const originalWrite = process.stdout.write;
  process.env.CIMOSA_EVAL_TELEMETRY = telemetryPath;
  process.stdout.write = () => true;
  try {
    io.emit({ systemMessage: 'WARNING: not validated' });
  } finally {
    process.stdout.write = originalWrite;
    if (previous === undefined) delete process.env.CIMOSA_EVAL_TELEMETRY; else process.env.CIMOSA_EVAL_TELEMETRY = previous;
  }
  const [line] = fs.readFileSync(telemetryPath, 'utf8').trimEnd().split('\n').map((entry) => JSON.parse(entry));
  assert.deepEqual([line.decision, line.reason], ['warn', 'WARNING: not validated']);
});
