'use strict';
// The stop hook when the starting point (baseSha) is lost or missing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { commitAll, makeStopProject, runStop, assertValidated } = require('../helpers');

test('SC-10 a clean run with a lost baseSha is realigned after the checks, with a warning that the commits since were not reviewed', async () => {
  const p = makeStopProject((log) => ({ lint: log('lint'), typecheck: log('typecheck'), architecture: log('architecture'), test: log('test') }));
  state.writeBaseSha(p.stateDir, 'f'.repeat(40));
  p.seed();
  const result = await runStop(p);
  assert.match(result.output.systemMessage, /starting point[\s\S]*NOT reviewed/);
  assert.match(result.stderr, /unreachable/);
  assert.deepEqual(p.runs(), ['lint', 'typecheck', 'architecture', 'test']);
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
});

test('SC-02 the stop needs no evidence when no test command is configured: the other three checks run and the diff is validated', async () => {
  const p = makeStopProject((log) => ({ lint: log('lint'), typecheck: log('typecheck'), architecture: log('architecture') }));
  p.edit();
  p.seed();
  assertValidated(await runStop(p), 'no test command');
  assert.deepEqual(p.runs(), ['lint', 'typecheck', 'architecture']);
});

test('SC-11 without baseSha a clean run checks the diff against HEAD, warns that the commits since were not reviewed and realigns baseSha, committed or not', async () => {
  for (const isCommitted of [false, true]) {
    const p = makeStopProject();
    fs.rmSync(path.join(p.stateDir, 'base-sha'));
    p.edit();
    if (isCommitted) commitAll(p.root, 'work');
    p.seed();
    const result = await runStop(p);
    assert.match(result.output.systemMessage, /starting point[\s\S]*NOT reviewed/, `committed ${isCommitted}`);
    assert.match(result.stderr, /baseSha is missing/, `committed ${isCommitted}`);
    assert.deepEqual(p.runs(), ['lint', 'test'], `committed ${isCommitted}`);
    assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root), `committed ${isCommitted}`);
  }
});

test('SC-11 without baseSha a failing check blocks and the block carries the warning', async () => {
  const p = makeStopProject((log) => ({ lint: `${log('lint')} && exit 1` }));
  p.edit();
  fs.rmSync(path.join(p.stateDir, 'base-sha'));
  const { output: blocked } = await runStop(p, { input: { stop_hook_active: true } });
  assert.equal(blocked.decision, 'block');
  assert.match(blocked.reason, /lint command failed[\s\S]*Warning: baseSha is missing/);
  assert.deepEqual(p.runs(), ['lint']);
});

test('SC-10 a failing check with an unreachable baseSha blocks and the block carries the warning', async () => {
  const p = makeStopProject((log) => ({ lint: `${log('lint')} && exit 1` }));
  state.writeBaseSha(p.stateDir, 'f'.repeat(40));
  const { output } = await runStop(p);
  assert.equal(output.decision, 'block');
  assert.match(output.reason, /lint command failed[\s\S]*Warning: baseSha .* unreachable/);
  assert.deepEqual(p.runs(), ['lint']);
});
