'use strict';
// What the stop hook decides on a diff, against real git: one repository advanced through a sequence.
// ORDER: the tests of this file depend on each other and run in the order written (SG-01 reads what GT-03 left).
// Each step is a real stop run (in process) with a stub runner for the checks, so the git and state files are real. Decisions that need no repository are in unit/gate-decision.test.js and unit/stop-checks.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../../hooks/scripts/lib/state');
const { commitAll, makeStopProject, stubExecute, runStop, assertValidated, NO_VERDICT } = require('../helpers');

const bytes = (step) => Buffer.from([0xff, step, 0xfe, 0x80 + step]);
const p = makeStopProject();
let validated; // the tracking of the diff validated by the second test

const checks = [p.log('lint'), p.log('test')];

test('SC-08 GT-02 a change committed after baseSha is checked in order; three PASS verdicts validate it through the stop, advance baseSha and reset the failed-round counter; the next stop skips', async () => {
  p.edit();
  p.write('image.bin', bytes(0));
  p.write('.env', 'VALUE=0');
  commitAll(p.root, 'work');
  state.writeFailedRounds(p.stateDir, 2);
  const hash = p.diffHash();
  p.seed();
  const runner = stubExecute();
  assertValidated(await runStop(p, { execute: runner.execute }));
  assert.deepEqual(runner.calls, checks);
  assert.ok(state.areChecksGreen(p.stateDir, hash));
  assert.ok(state.isDiffValidated(p.stateDir, hash));
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
  assert.equal(state.readFailedRounds(p.stateDir), 0);
  assertValidated(await runStop(p, { execute: runner.execute }), 'second stop');
  assert.deepEqual(runner.calls, checks, 'the second stop ran no check');
});

test('GT-03 GT-06 checks cached green are not run again; a failed round counts from the counter the validation reset, and the next validation needs no check', async () => {
  p.edit('next\n');
  p.write('image.bin', bytes(1));
  p.write('.env', 'VALUE=1');
  const tracking = p.tracking(); // the files do not change in this test, so one snapshot serves every step
  const first = stubExecute();
  const missing = (await runStop(p, { execute: first.execute })).output;
  assert.equal(missing.decision, 'block');
  assert.match(missing.reason, NO_VERDICT);
  assert.deepEqual(first.calls, checks);
  assert.equal(state.isDiffValidated(p.stateDir, tracking.snapshot.hash), false, 'missing verdicts validate nothing');
  // The checks are cached green: with the verdicts still missing and a failing runner, the gate answers again and no command runs.
  const again = stubExecute(1);
  assert.match((await runStop(p, { execute: again.execute })).output.reason, NO_VERDICT);
  assert.deepEqual(again.calls, []);

  // The counter was 2 before the validation of the first test: without its reset this round would be the third.
  p.seed('FAIL', tracking.review.hash);
  const second = stubExecute(1);
  const failed = (await runStop(p, { execute: second.execute })).output;
  assert.match(failed.reason, /^The review round failed/);
  assert.doesNotMatch(failed.reason, /rethinking/);
  assert.equal(state.readFailedRounds(p.stateDir), 1);

  p.seed('PASS', tracking.review.hash);
  assertValidated(await runStop(p, { execute: second.execute }));
  assert.deepEqual(second.calls, []);
  assert.ok(state.isDiffValidated(p.stateDir, tracking.snapshot.hash));
  validated = { ...tracking };
});

// Each kind changes alone, then goes back to the validated content, so the next one starts from the validated files again.
const invisibleChanges = [
  ['binary', () => p.write('image.bin', bytes(2)), () => p.write('image.bin', bytes(1))],
  ['sensitive', () => p.write('.env', 'VALUE=2'), () => p.write('.env', 'VALUE=1')],
];
for (const [kind, change, restore] of invisibleChanges) {
  test(`SG-01 a ${kind} change that the diff text cannot show is never taken as validated: the next stop checks and blocks again`, async () => {
    assert.ok(validated, 'the GT-03 GT-06 test above did not finish, so there is no validated diff to compare with');
    const skipped = stubExecute(1);
    assertValidated(await runStop(p, { execute: skipped.execute }), 'the validated files are skipped');
    assert.deepEqual(skipped.calls, []);
    change();
    const changed = p.tracking();
    const withoutIndexLines = (text) => text.replace(/^index .*\n/gm, '');
    assert.equal(withoutIndexLines(changed.snapshot.text), withoutIndexLines(validated.snapshot.text));
    assert.notEqual(changed.snapshot.hash, validated.snapshot.hash);
    const failing = stubExecute(1);
    const result = await runStop(p, { execute: failing.execute });
    assert.equal(result.output.decision, 'block');
    assert.match(result.output.reason, /^The lint command failed/);
    assert.equal(failing.calls.length, 1, 'the checks ran (lint failed first)');
    assert.equal(state.isDiffValidated(p.stateDir, changed.snapshot.hash), false);
    restore();
  });
}
