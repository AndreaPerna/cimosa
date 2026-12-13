'use strict';
// Which checks stop runs and how their results are reported, with a stub runner and files in a temp state directory.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { runChecks, runStopChecks, isAlreadyHandled, isNoProgressRepeat, finish } = require('../../../hooks/scripts/stop');
const { makeTempDirectory } = require('./fixtures');

const commands = { lint: 'run lint', typecheck: 'run typecheck', architecture: 'run architecture', test: 'run test' };
const order = ['lint', 'typecheck', 'architecture', 'test'];

// results: command -> { status, output }; every command not listed passes.
function stubRunner(results = {}) {
  const calls = [];
  const execute = async (command, options) => {
    calls.push({ command, cwd: options.cwd });
    return { status: 0, output: '', timedOut: false, ...results[command] };
  };
  return { calls, execute };
}

test('SC-02 runs lint, typecheck, architecture, test in order in the project root and reports green as no block', async () => {
  const runner = stubRunner();
  assert.deepEqual(await runChecks(commands, '/the/root', runner.execute), {});
  assert.deepEqual(runner.calls.map((call) => call.command), order.map((name) => commands[name]));
  assert.ok(runner.calls.every((call) => call.cwd === '/the/root'));
});

for (const failing of order) {
  test(`SC-05 a failing ${failing} command blocks with its output tail and nothing runs after it`, async () => {
    const output = Array.from({ length: 40 }, (_, index) => `line ${index + 1}`).join('\n');
    const runner = stubRunner({ [commands[failing]]: { status: 1, output } });
    const result = await runChecks(commands, '/the/root', runner.execute);
    assert.equal(result.blockKind, 'commandFailed');
    assert.equal(result.blockCause, `command:${commands[failing]}`);
    assert.match(result.blockReason, new RegExp(`^The ${failing} command failed \\(${commands[failing]}\\)\\.\\nline 11\\n`));
    assert.match(result.blockReason, /line 40$/);
    assert.doesNotMatch(result.blockReason, /line 10\n/);
    assert.deepEqual(runner.calls.map((call) => call.command), order.slice(0, order.indexOf(failing) + 1).map((name) => commands[name]));
  });
}

test('SC-06 the final message plays no part: a failure never mentions it, a green run needs nothing but the commands', async () => {
  const failed = await runChecks(commands, '/the/root', stubRunner({ [commands.lint]: { status: 2, output: 'bad' } }).execute);
  assert.doesNotMatch(failed.blockReason, /final message/);
  assert.deepEqual(await runChecks(commands, '/the/root', stubRunner().execute), {});
});

test('SC-07 without a test command no test is run and none is needed', async () => {
  const runner = stubRunner();
  const { test: omitted, ...withoutTest } = commands;
  assert.deepEqual(await runChecks(withoutTest, '/the/root', runner.execute), {});
  assert.deepEqual(runner.calls.map((call) => call.command), ['run lint', 'run typecheck', 'run architecture']);
});

test('SC-05 a command that timed out or was killed (no exit status) counts as failed', async () => {
  const runner = stubRunner({ [commands.lint]: { status: null, timedOut: true, output: 'slow' } });
  assert.equal((await runChecks(commands, '/the/root', runner.execute)).blockKind, 'commandFailed');
});

function makeTracking(snapshot = {}) {
  return { root: makeTempDirectory(), stateDir: makeTempDirectory(), snapshot: { hash: 'S1', isReliable: true, isEmpty: false, ...snapshot }, isBaseLost: false, review: { hash: 'R1', isEmpty: false } };
}

test('SC-01 an empty diff is already handled, so no check runs', () => {
  assert.equal(isAlreadyHandled(makeTracking({ isEmpty: true })), true);
});

test('SC-03 an already validated diff is skipped', () => {
  const tracking = makeTracking();
  assert.equal(isAlreadyHandled(tracking), false);
  state.markDiffValidated(tracking.stateDir, 'S1');
  assert.equal(isAlreadyHandled(tracking), true);
});

test('SC-04 a diff equal to escapedHash is skipped', () => {
  const tracking = makeTracking();
  state.writeEscapedHash(tracking.stateDir, 'S1');
  assert.equal(isAlreadyHandled(tracking), true);
  assert.equal(isAlreadyHandled({ ...tracking, snapshot: { ...tracking.snapshot, hash: 'S2' } }), false);
});

test('SG-01 nothing recorded counts when the snapshot may leave changes out (unreliable snapshot or lost base)', () => {
  const unreliable = makeTracking({ isEmpty: true, isReliable: false });
  const lostBase = { ...makeTracking({ isEmpty: true }), isBaseLost: true };
  for (const tracking of [unreliable, lostBase]) {
    state.markDiffValidated(tracking.stateDir, 'S1');
    state.writeEscapedHash(tracking.stateDir, 'S1');
    assert.equal(isAlreadyHandled(tracking), false);
  }
});

test('SG-02 a diff that git cannot compute blocks and is never validated', async () => {
  const tracking = makeTracking({ isFailed: true });
  const result = await runStopChecks({}, { commands, testPaths: [] }, tracking, []);
  assert.equal(result.kind, 'commandFailed');
  assert.match(result.reason, /git cannot compute the changes/);
  assert.equal(state.isDiffValidated(tracking.stateDir, 'S1'), false);
});

test('GT-03 checks cached green are not run again when only verdicts are missing', async () => {
  const tracking = makeTracking();
  state.markChecksGreen(tracking.stateDir, 'S1');
  // a command that would fail if it ran: the block must come from the gate
  const result = await runStopChecks({}, { commands: { lint: 'exit 1' }, testPaths: [], projectRoot: tracking.root }, tracking, []);
  assert.equal(result.kind, 'verdictMissing');
  assert.match(result.reason, /^No verdict for the current diff/);
});

test('EX-02 an exempt-only diff (empty review) still blocks on a failing check', async () => {
  const tracking = { ...makeTracking(), review: { hash: 'R0', isEmpty: true } };
  const runner = stubRunner({ 'run lint': { status: 1, output: 'bad' } });
  const result = await runStopChecks({}, { commands: { lint: 'run lint' }, testPaths: [] }, tracking, [], runner.execute);
  assert.equal(result.kind, 'commandFailed');
  assert.match(result.reason, /^The lint command failed/);
});

test('SC-10 SC-11 a failing check message carries the warnings, such as an unreachable or missing baseSha', () => {
  const failed = finish({ kind: 'commandFailed', reason: 'The lint command failed (run lint).\nbad' }, ['baseSha ffff is unreachable: the diff is treated as non-empty'], false);
  assert.equal(failed.decision, 'block');
  assert.match(failed.reason, /lint command failed[\s\S]*Warning: baseSha .* unreachable/);
});

// Release after a repeated block with no progress.
const commandBlock = { kind: 'commandFailed', cause: 'command:run test', reason: 'The test command failed (run test).\nboom' };
const reviewBlock = { kind: 'reviewRoundFailed', cause: 'reviewers:cimosa:reviewer-tests', reason: 'The review round failed for the current diff: cimosa:reviewer-tests' };
const missingBlock = { kind: 'verdictMissing', cause: 'missing:cimosa:reviewer-tests', reason: 'No verdict for the current diff from: cimosa:reviewer-tests' };
const chain = { stop_hook_active: true };
const trackingAt = (tracking, hash) => ({ ...tracking, snapshot: { ...tracking.snapshot, hash } });

const sameTwice = [
  ['RL-01 the same command failing twice on the same diff', commandBlock],
  ['RL-03 the same reviewers failing twice on the same diff', reviewBlock],
  ['RL-07 the same missing verdicts twice on the same diff', missingBlock],
];
for (const [name, block] of sameTwice) {
  test(`${name} releases with a not-validated warning, and a new prompt blocks again`, () => {
    const tracking = makeTracking();
    assert.equal(isNoProgressRepeat(chain, tracking, block), false);
    assert.equal(isNoProgressRepeat(chain, tracking, block), true);
    const released = finish(block, ['a warning'], true);
    assert.equal(released.decision, undefined);
    assert.match(released.systemMessage, /NOT validated/);
    assert.ok(released.systemMessage.includes(block.reason));
    assert.match(released.systemMessage, /Warning: a warning/);
    assert.equal(isNoProgressRepeat({}, tracking, block), false);
    assert.equal(isNoProgressRepeat({}, tracking, block), false);
  });
}

test('RL-02 the first failure always blocks, even when a stop hook is already active', () => {
  assert.equal(isNoProgressRepeat(chain, makeTracking(), commandBlock), false);
  assert.equal(finish(commandBlock, [], false).decision, 'block');
});

const changes = [
  ['RL-04 the diff changed between two failures of the same command', commandBlock, commandBlock, 'S2'],
  ['RL-05 a different command fails on the same diff', commandBlock, { ...commandBlock, cause: 'command:run typecheck' }, 'S1'],
  ['RL-06 a different set of reviewers fails on the same diff', reviewBlock, { ...reviewBlock, cause: 'reviewers:cimosa:reviewer-correctness,cimosa:reviewer-tests' }, 'S1'],
  ['RL-08 the diff changed between two missing-verdict blocks', missingBlock, missingBlock, 'S2'],
  ['RL-08 the set of missing verdicts changed on the same diff', missingBlock, { ...missingBlock, cause: 'missing:cimosa:anti-cheat-judge,cimosa:reviewer-tests' }, 'S1'],
];
for (const [name, first, second, secondHash] of changes) {
  test(`${name}: blocks again`, () => {
    const tracking = makeTracking();
    assert.equal(isNoProgressRepeat(chain, tracking, first), false);
    assert.equal(isNoProgressRepeat(chain, trackingAt(tracking, secondHash), second), false);
  });
}

test('RL-09 a corrupt stored previous block counts as no previous block', () => {
  const tracking = makeTracking();
  assert.equal(isNoProgressRepeat(chain, tracking, commandBlock), false);
  fs.writeFileSync(path.join(tracking.stateDir, 'last-stop-block.json'), '{not json');
  assert.equal(isNoProgressRepeat(chain, tracking, commandBlock), false);
});

test('a running-review notice and a rethink block are not remembered, so they never release', () => {
  const tracking = makeTracking();
  const notices = [{ kind: 'reviewRunning', cause: undefined, reason: 'in progress' }, { kind: null, cause: 'reviewers:x', reason: 'rethinking' }];
  for (const notice of notices) {
    assert.equal(isNoProgressRepeat(chain, tracking, notice), false);
    assert.equal(isNoProgressRepeat(chain, tracking, notice), false);
  }
  assert.equal(finish(notices[0], [], false).systemMessage, 'in progress');
});
