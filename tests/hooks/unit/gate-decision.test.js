'use strict';
// The stop gate decided from verdict and marker files in a temp state directory: no git, no spawn.
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../../hooks/scripts/lib/state');
const { findGateBlockReason, isAlreadyHandled, decideProject } = require('../../../hooks/scripts/stop');
const { REVIEW_AGENT_TYPES } = require('../../../hooks/scripts/lib/review-agents');
const { makeTempDirectory, makeProject } = require('./fixtures');

const [judge, correctness, tests] = REVIEW_AGENT_TYPES;
const MISSING_REASON = /^No verdict for the current diff/;

function makeGate() {
  const stateDir = makeTempDirectory();
  return {
    stateDir,
    // review.hash keys the verdicts, snapshot.hash is the whole diff
    tracking: (reviewHash = 'R1', snapshotHash = 'S1') => ({ stateDir, review: { hash: reviewHash, isEmpty: false }, snapshot: { hash: snapshotHash, isReliable: true }, isBaseLost: false }),
    verdicts: (hash, byAgent) => Object.entries(byAgent).forEach(([agentType, verdict]) => state.writeVerdict(stateDir, hash, agentType, { verdict })),
  };
}
const allWith = (verdict, overrides = {}) => ({ ...Object.fromEntries(REVIEW_AGENT_TYPES.map((agentType) => [agentType, verdict])), ...overrides });
const taskOf = (id, agentType, overrides = {}) => ({ id, type: 'subagent', status: 'running', agent_type: agentType, ...overrides });

test('GT-01 blocks listing the agent types without a verdict, and a PASS for an older hash does not count', () => {
  const gate = makeGate();
  gate.verdicts('R0', allWith('PASS'));
  gate.verdicts('R1', { [judge]: 'PASS', [correctness]: 'PASS' });
  const result = findGateBlockReason(gate.tracking(), []);
  assert.equal(result.kind, 'verdictMissing');
  assert.equal(result.cause, `missing:${tests}`);
  assert.match(result.reason, MISSING_REASON);
  assert.ok(result.reason.includes(tests));
  assert.equal(result.reason.includes(judge), false);
});

test('GT-02 three PASS verdicts for the review hash pass the gate', () => {
  const gate = makeGate();
  gate.verdicts('R1', allWith('PASS'));
  assert.equal(findGateBlockReason(gate.tracking(), []), null);
});

test('GT-09 verdicts count by the review hash only: those for an older diff do not', () => {
  const gate = makeGate();
  gate.verdicts('R1', allWith('PASS'));
  assert.match(findGateBlockReason(gate.tracking('R2'), []).reason, MISSING_REASON);
});

test('GT-04 a failed round is counted once per hash; the third blocks once and records the escape for its diff', () => {
  const gate = makeGate();
  for (let round = 1; round <= 3; round += 1) {
    gate.verdicts(`R${round}`, allWith('PASS', { [tests]: 'FAIL' }));
    const tracking = gate.tracking(`R${round}`, `S${round}`);
    const first = findGateBlockReason(tracking, []);
    assert.ok(first.reason.includes(tests), `round ${round}`);
    assert.equal(first.cause, `reviewers:${tests}`);
    if (round < 3) {
      assert.match(findGateBlockReason(tracking, []).reason, /^The review round failed/);
      assert.equal(state.readFailedRounds(gate.stateDir), round);
      assert.equal(state.readEscapedHash(gate.stateDir), null);
    }
  }
  assert.equal(state.readEscapedHash(gate.stateDir), 'S3');
  assert.equal(state.readFailedRounds(gate.stateDir), 0);
  assert.equal(state.isDiffValidated(gate.stateDir, 'S3'), false);
  assert.equal(isAlreadyHandled(gate.tracking('R3', 'S3')), true);
  assert.equal(isAlreadyHandled(gate.tracking('R4', 'S4')), false);
  assert.match(findGateBlockReason(gate.tracking('R4', 'S4'), []).reason, MISSING_REASON);
  assert.equal(state.readFailedRounds(gate.stateDir), 0);
});

test('GT-05 the third failed round gives the rethinking reason exactly once', () => {
  const gate = makeGate();
  for (let round = 1; round <= 3; round += 1) {
    gate.verdicts(`R${round}`, allWith('FAIL'));
    const result = findGateBlockReason(gate.tracking(`R${round}`, `S${round}`), []);
    assert.equal(/rethinking/.test(result.reason), round === 3, `round ${round}`);
    assert.equal(result.kind, round === 3 ? null : 'reviewRoundFailed');
  }
});

test('GT-06 a validation between failed rounds resets the counter, so rounds count only when consecutive', () => {
  const gate = makeGate();
  for (const round of [1, 2]) {
    gate.verdicts(`R${round}`, allWith('FAIL'));
    findGateBlockReason(gate.tracking(`R${round}`, `S${round}`), []);
  }
  assert.equal(state.readFailedRounds(gate.stateDir), 2);
  state.writeFailedRounds(gate.stateDir, 0); // what recordValidation does on a pass (checked with git in integration/stop-git.test.js)
  gate.verdicts('R4', allWith('FAIL'));
  const result = findGateBlockReason(gate.tracking('R4', 'S4'), []);
  assert.doesNotMatch(result.reason, /rethinking/);
  assert.equal(state.readFailedRounds(gate.stateDir), 1);
});

test('GT-07 an incomplete set of verdicts with a FAIL is not a round', () => {
  const gate = makeGate();
  gate.verdicts('R1', { [judge]: 'FAIL' });
  assert.match(findGateBlockReason(gate.tracking(), []).reason, MISSING_REASON);
  assert.equal(state.readFailedRounds(gate.stateDir), 0);
});

test('GT-17 a changed diff with the same review hash neither clears a FAIL nor counts a new round, and the escape stays on its own diff', () => {
  const gate = makeGate();
  gate.verdicts('R1', allWith('FAIL'));
  assert.match(findGateBlockReason(gate.tracking('R1', 'S1'), []).reason, /^The review round failed/);
  assert.match(findGateBlockReason(gate.tracking('R1', 'S1 and a document'), []).reason, /^The review round failed/);
  assert.equal(state.readFailedRounds(gate.stateDir), 1);
  for (const round of [2, 3]) {
    gate.verdicts(`R${round}`, allWith('FAIL'));
    findGateBlockReason(gate.tracking(`R${round}`, `S${round}`), []);
  }
  assert.equal(isAlreadyHandled(gate.tracking('R3', 'S3')), true);
  assert.equal(isAlreadyHandled(gate.tracking('R3', 'S3 and a document')), false);
});

test('GT-18 verdicts recorded for an empty review do not cover the source files that the checks change', () => {
  const gate = makeGate();
  gate.verdicts('EMPTY', allWith('PASS'));
  assert.equal(findGateBlockReason({ ...gate.tracking('EMPTY'), review: { hash: 'EMPTY', isEmpty: true } }, []), null);
  assert.match(findGateBlockReason(gate.tracking('AFTER-CHECKS'), []).reason, MISSING_REASON);
});

test('GT-19 state keyed by the whole diff (0.1.0) neither counts as a review nor lets a reviewer count as running', () => {
  const gate = makeGate();
  gate.verdicts('S1', allWith('PASS'));
  REVIEW_AGENT_TYPES.forEach((agentType, index) => state.writeAgentHash(gate.stateDir, `bg-${index}`, 'S1'));
  const tracking = gate.tracking('R1', 'S1');
  assert.match(findGateBlockReason(tracking, []).reason, MISSING_REASON);
  const tasks = REVIEW_AGENT_TYPES.map((agentType, index) => taskOf(`bg-${index}`, agentType));
  assert.match(findGateBlockReason(tracking, tasks).reason, MISSING_REASON);
  state.markDiffValidated(gate.stateDir, 'S1');
  assert.equal(isAlreadyHandled(tracking), true);
  assert.equal(isAlreadyHandled(gate.tracking('R1', 'S1 and a document')), false);
});

function makeRunningReview() {
  const gate = makeGate();
  REVIEW_AGENT_TYPES.forEach((agentType, index) => state.writeAgentHash(gate.stateDir, `bg-${index}`, 'R1'));
  return { gate, tasks: REVIEW_AGENT_TYPES.map((agentType, index) => taskOf(`bg-${index}`, agentType)) };
}

test('GT-10 the turn ends unvalidated, with a warning, while every missing reviewer runs on the current diff; the gate applies again when they finish', () => {
  const { gate, tasks } = makeRunningReview();
  const running = findGateBlockReason(gate.tracking(), tasks);
  assert.equal(running.kind, 'reviewRunning');
  assert.match(running.reason, /in progress[\s\S]*NOT validated/);
  gate.verdicts('R1', { [judge]: 'PASS' });
  assert.equal(findGateBlockReason(gate.tracking(), tasks.slice(1)).kind, 'reviewRunning');
  assert.match(findGateBlockReason(gate.tracking(), []).reason, MISSING_REASON);
  gate.verdicts('R1', allWith('PASS'));
  assert.equal(findGateBlockReason(gate.tracking(), []), null);
});

const replaceLast = (overrides) => (tasks) => [...tasks.slice(0, 2), { ...tasks[2], ...overrides }];
const notRunning = {
  'finished without a verdict': (tasks) => tasks.slice(0, 2),
  'listed as failed': replaceLast({ status: 'failed' }),
  'listed as completed': replaceLast({ status: 'completed' }),
  'never recorded at start': replaceLast({ id: 'unknown' }),
  'other agent type': replaceLast({ agent_type: 'general-purpose' }),
  'not a subagent': replaceLast({ type: 'shell' }),
  'no task list': () => undefined,
  'malformed task list': () => 'running',
  'malformed entries': () => [null, 1, {}],
};
for (const [name, change] of Object.entries(notRunning)) {
  test(`GT-11 blocks when a missing reviewer is not provably running: ${name}`, () => {
    const { gate, tasks } = makeRunningReview();
    const result = findGateBlockReason(gate.tracking(), change(tasks));
    assert.equal(result.kind, 'verdictMissing');
    assert.match(result.reason, MISSING_REASON);
  });
}

test('GT-12 blocks when the running reviewers started on an older diff', () => {
  const { gate, tasks } = makeRunningReview();
  assert.equal(findGateBlockReason(gate.tracking('R2'), tasks).kind, 'verdictMissing');
});

test('GT-12 blocks when the running reviewers are the rest of a set where one already failed', () => {
  const { gate, tasks } = makeRunningReview();
  gate.verdicts('R1', { [judge]: 'FAIL' });
  assert.equal(findGateBlockReason(gate.tracking(), tasks.slice(1)).kind, 'verdictMissing');
});

test('GT-08 the stop hook does nothing at the lite level and with absent config', async () => {
  for (const config of [{ level: 'lite', commands: {} }, undefined]) {
    const root = makeProject(config);
    assert.equal(await decideProject({ cwd: root }, root, { CLAUDE_PLUGIN_DATA: makeTempDirectory() }), null, JSON.stringify(config));
  }
});
