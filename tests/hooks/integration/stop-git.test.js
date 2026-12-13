'use strict';
// What the stop hook decides on a diff, against real git: one repository advanced through a sequence, the tests of this file run in order.
// The checks are a stub runner, so only the git state is real. Decisions that need no repository are in unit/gate-decision.test.js and unit/stop-checks.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../../hooks/scripts/lib/state');
const stop = require('../../../hooks/scripts/stop');
const { commitAll, makeStopProject, stubExecute } = require('../helpers');

const config = { commands: { lint: 'run lint', test: 'run test' }, testPaths: [] };
const bytes = (step) => Buffer.from([0xff, step, 0xfe, 0x80 + step]);
const p = makeStopProject();
let validated; // the tracking of the diff validated by the second test
const checksOf = (tracking, execute, input = {}) => stop.runStopChecks(input, config, tracking, [], execute);

test('SC-08 GT-02 a change committed after baseSha is checked in order; three PASS verdicts validate it, advance baseSha and reset the failed-round counter', async () => {
  p.edit();
  p.write('image.bin', bytes(0));
  p.write('.env', 'VALUE=0');
  commitAll(p.root, 'work');
  state.writeFailedRounds(p.stateDir, 2);
  const tracking = p.tracking();
  const hash = tracking.snapshot.hash;
  p.seed('PASS', tracking.review.hash);
  const runner = stubExecute();
  assert.equal(await checksOf(tracking, runner.execute), null);
  assert.deepEqual(runner.calls, ['run lint', 'run test']);
  assert.ok(state.areChecksGreen(p.stateDir, hash));
  assert.ok(state.isDiffValidated(p.stateDir, hash));
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
  assert.equal(state.readFailedRounds(p.stateDir), 0);
});

test('GT-03 GT-06 checks cached green are not run again; a failed round counts from the counter the validation reset, and the next validation needs no check', async () => {
  p.edit('next\n');
  p.write('image.bin', bytes(1));
  p.write('.env', 'VALUE=1');
  const tracking = p.tracking(); // the files do not change in this test, so one snapshot serves every step
  const first = stubExecute();
  const missing = await checksOf(tracking, first.execute);
  assert.equal(missing.kind, 'verdictMissing');
  assert.deepEqual(first.calls, ['run lint', 'run test']);

  // The counter was 2 before the validation of the first test: without its reset this round would be the third.
  p.seed('FAIL', tracking.review.hash);
  const second = stubExecute(1);
  const failed = await checksOf(tracking, second.execute);
  assert.match(failed.reason, /^The review round failed/);
  assert.equal(state.readFailedRounds(p.stateDir), 1);

  p.seed('PASS', tracking.review.hash);
  assert.equal(await checksOf(tracking, second.execute), null);
  assert.deepEqual(second.calls, []);
  assert.ok(state.isDiffValidated(p.stateDir, tracking.snapshot.hash));
  validated = { ...tracking };
});

test('SG-01 a change that the diff text cannot show (binary, sensitive) is never taken as validated: the next stop checks and blocks again', async () => {
  assert.equal(stop.isAlreadyHandled(validated), true);
  p.write('image.bin', bytes(2));
  p.write('.env', 'VALUE=2');
  const changed = p.tracking();
  const withoutIndexLines = (text) => text.replace(/^index .*\n/gm, '');
  assert.equal(withoutIndexLines(changed.snapshot.text), withoutIndexLines(validated.snapshot.text));
  assert.notEqual(changed.snapshot.hash, validated.snapshot.hash);
  assert.equal(stop.isAlreadyHandled(changed), false);
  const failing = stubExecute(1);
  const result = await checksOf(changed, failing.execute);
  assert.match(result.reason, /^The lint command failed/);
  assert.equal(state.isDiffValidated(p.stateDir, changed.snapshot.hash), false);
});
