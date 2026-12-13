'use strict';
// The stop hook itself (run in process, stub runner, real git): the third failed review round blocks once, then only that diff escapes, without being validated.
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../../hooks/scripts/lib/state');
const { REVIEW_AGENT_TYPES } = require('../../../hooks/scripts/lib/review-agents');
const { makeStopProject, stubExecute, runStop, assertValidated, NO_VERDICT } = require('../helpers');

const tests = REVIEW_AGENT_TYPES[2];
const stopWith = (p, runner) => runStop(p, { execute: runner.execute });

// Verdicts for the current review: PASS for everyone but the listed types, which FAIL.
function seedFailing(p, failingTypes) {
  const { hash } = p.reviewSnapshot();
  for (const agentType of REVIEW_AGENT_TYPES) state.writeVerdict(p.stateDir, hash, agentType, { verdict: failingTypes.includes(agentType) ? 'FAIL' : 'PASS' });
}

test('GT-04 a failed round is counted once per hash; the third blocks once, then that diff escapes without validation', async () => {
  const p = makeStopProject();
  const runner = stubExecute();
  const hashes = [];
  for (let round = 1; round <= 3; round += 1) {
    p.edit(`round ${round}\n`);
    hashes.push(p.diffHash());
    seedFailing(p, [tests]);
    const first = (await stopWith(p, runner)).output;
    assert.equal(first.decision, 'block', `round ${round}`);
    assert.ok(first.reason.includes(tests), `round ${round}`);
    assert.equal(/rethinking/.test(first.reason), round === 3, `round ${round}: the rethink reason comes with the third round only`);
    if (round < 3) {
      assert.equal((await stopWith(p, runner)).output.decision, 'block', `round ${round} again`);
      assert.equal(state.readFailedRounds(p.stateDir), round);
      assert.equal(state.readEscapedHash(p.stateDir), null);
    }
  }
  const callsBefore = runner.calls.length;
  assertValidated(await stopWith(p, runner), 'the escape');
  assert.equal(runner.calls.length, callsBefore, 'the escape ran no check');
  assert.equal(state.readEscapedHash(p.stateDir), hashes[2]);
  assert.equal(state.readFailedRounds(p.stateDir), 0);
  assert.equal(state.isDiffValidated(p.stateDir, hashes[2]), false);
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
  p.edit('after escape\n');
  assert.equal((await stopWith(p, runner)).output.decision, 'block', 'another hash goes through the gate');
  assert.equal(state.readFailedRounds(p.stateDir), 0);
});

test('GT-17 a document neither clears a FAIL, counts a new round, nor widens the escape to other diffs', async () => {
  const p = makeStopProject();
  const runner = stubExecute();
  p.edit();
  seedFailing(p, REVIEW_AGENT_TYPES);
  assert.match((await stopWith(p, runner)).output.reason, /^The review round failed/);
  p.write('NOTES.md');
  assert.match((await stopWith(p, runner)).output.reason, /^The review round failed/);
  assert.equal(state.readFailedRounds(p.stateDir), 1);
  for (const round of [2, 3]) {
    p.edit(`round ${round}\n`);
    seedFailing(p, REVIEW_AGENT_TYPES);
    assert.equal((await stopWith(p, runner)).output.decision, 'block', `round ${round}`);
  }
  assertValidated(await stopWith(p, runner), 'the escape');
  p.write('NOTES.md', 'after the escape\n');
  assert.equal((await stopWith(p, runner)).output.decision, 'block', 'a document after the escape');
  p.edit('changed code\n');
  assert.match((await stopWith(p, runner)).output.reason, NO_VERDICT);
  assert.equal(state.isDiffValidated(p.stateDir, p.diffHash()), false);
});

test('GT-06 a pass between failed rounds resets the counter, so rounds are consecutive only', async () => {
  const p = makeStopProject();
  const runner = stubExecute();
  for (const round of [1, 2]) {
    p.edit(`round ${round}\n`);
    seedFailing(p, REVIEW_AGENT_TYPES);
    assert.equal((await stopWith(p, runner)).output.decision, 'block');
  }
  assert.equal(state.readFailedRounds(p.stateDir), 2);
  p.edit('three\n');
  p.seed();
  assertValidated(await stopWith(p, runner), 'the pass');
  assert.equal(state.readFailedRounds(p.stateDir), 0);
  p.edit('four\n');
  seedFailing(p, REVIEW_AGENT_TYPES);
  const { reason } = (await stopWith(p, runner)).output;
  assert.doesNotMatch(reason, /rethinking/);
  assert.equal(state.readFailedRounds(p.stateDir), 1);
});
