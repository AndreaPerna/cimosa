'use strict';
// The stop hook itself (run in process, stub runner, real git): a diff that is empty, validated or escaped is skipped, a hook that is off does nothing.
// A failing runner proves that nothing ran: without the skip, the checks would run and block.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { REVIEW_AGENT_TYPES } = require('../../../hooks/scripts/lib/review-agents');
const { git, makeStopProject, stubExecute, runStop, assertValidated } = require('../helpers');

const [judge, correctness, tests] = REVIEW_AGENT_TYPES;
const stopWith = (p, runner, input) => runStop(p, { execute: runner.execute, input });

async function assertSkipped(p, label) {
  const failing = stubExecute(1);
  assertValidated(await stopWith(p, failing), label);
  assert.deepEqual(failing.calls, [], `${label}: no check ran`);
}

test('SC-01 an empty diff is skipped: no check runs', async () => {
  await assertSkipped(makeStopProject(), 'empty diff');
});

test('SC-03 an already validated diff is skipped on the next stop', async () => {
  const p = makeStopProject();
  p.edit();
  p.seed();
  const runner = stubExecute();
  assertValidated(await stopWith(p, runner), 'first stop');
  assert.equal(runner.calls.length, 2);
  assertValidated(await stopWith(p, runner), 'second stop');
  assert.equal(runner.calls.length, 2, 'the second stop ran no check');

  // Validated in the state, with no verdict and no cached green checks: only the skip keeps the stop silent.
  const marked = makeStopProject();
  marked.edit();
  state.markDiffValidated(marked.stateDir, marked.diffHash());
  await assertSkipped(marked, 'validated diff');
});

test('SC-04 a diff equal to escapedHash is skipped, any other diff goes through the checks', async () => {
  const p = makeStopProject();
  p.edit();
  state.writeEscapedHash(p.stateDir, p.diffHash());
  await assertSkipped(p, 'escaped diff');
  p.edit('more\n');
  const failing = stubExecute(1);
  assert.equal((await stopWith(p, failing)).output.decision, 'block');
  assert.equal(failing.calls.length, 1);
});

test('SG-04 a snapshot that may leave changes out is never taken as validated or escaped', async () => {
  const lost = makeStopProject();
  lost.edit();
  fs.rmSync(path.join(lost.stateDir, 'base-sha'));
  const lostHash = lost.diffHash();
  state.markDiffValidated(lost.stateDir, lostHash);
  state.writeEscapedHash(lost.stateDir, lostHash);
  const lostRunner = stubExecute(1);
  assert.equal((await stopWith(lost, lostRunner)).output.decision, 'block', 'lost base');
  assert.equal(lostRunner.calls.length, 1, 'lost base: the checks ran');

  const unreliable = makeStopProject();
  unreliable.edit();
  git(unreliable.root, 'config', 'diff.algorithm', 'bogus');
  const failedHash = unreliable.diffHash();
  state.markDiffValidated(unreliable.stateDir, failedHash);
  state.writeEscapedHash(unreliable.stateDir, failedHash);
  const output = (await stopWith(unreliable, stubExecute())).output;
  assert.equal(output.decision, 'block', 'unreliable snapshot');
  assert.match(output.reason, /git cannot compute the changes/);
});

test('GT-08 at lite level and with absent config the stop does nothing, even with a diff', async () => {
  for (const level of ['lite', 'absent']) {
    const p = makeStopProject();
    p.edit();
    if (level === 'lite') fs.writeFileSync(path.join(p.root, '.cimosa', 'config.json'), JSON.stringify({ level: 'lite', commands: { lint: p.log('lint') } }));
    else fs.rmSync(path.join(p.root, '.cimosa'), { recursive: true });
    await assertSkipped(p, level);
    assert.deepEqual(p.runs(), [], level);
    assert.equal(state.isDiffValidated(p.stateDir, p.diffHash()), false, level);
  }
});

test('GT-01 a stop with a verdict missing blocks listing it; a stale PASS does not count and nothing is validated', async () => {
  const p = makeStopProject();
  p.edit();
  const stale = p.diffHash();
  p.seed();
  p.edit('second\n');
  const { hash } = p.reviewSnapshot();
  for (const agentType of [judge, correctness]) state.writeVerdict(p.stateDir, hash, agentType, { verdict: 'PASS' });
  const result = await stopWith(p, stubExecute());
  assert.equal(result.output.decision, 'block');
  assert.ok(result.output.reason.includes(tests));
  assert.equal(result.output.reason.includes(judge), false);
  assert.equal(state.isDiffValidated(p.stateDir, stale), false);
  assert.equal(state.isDiffValidated(p.stateDir, p.diffHash()), false);
});

test('GT-03 checks cached green for the diff are not run again: the stop is silent, and a failing runner is never called', async () => {
  const p = makeStopProject();
  p.edit();
  state.markChecksGreen(p.stateDir, p.diffHash());
  p.seed();
  const failing = stubExecute(1);
  assertValidated(await stopWith(p, failing));
  assert.deepEqual(failing.calls, []);
  assert.ok(state.isDiffValidated(p.stateDir, p.diffHash()));
});
