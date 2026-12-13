'use strict';
// The stop hook in process with the real runner: real commands run, print and change files, and what they print reaches the block.
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../../hooks/scripts/lib/state');
const { makeStopProject, runStop, assertValidated, NO_VERDICT } = require('../helpers');

const ORDER = ['lint', 'typecheck', 'architecture', 'test'];
const allFour = (log) => Object.fromEntries(ORDER.map((name) => [name, log(name)]));

test('SC-02 lint, typecheck, architecture and test run in this order; on green the checks are green, the diff validated and baseSha at HEAD', async () => {
  const p = makeStopProject(allFour);
  p.edit();
  p.seed();
  const hash = p.diffHash();
  assertValidated(await runStop(p));
  assert.deepEqual(p.runs(), ORDER);
  assert.ok(state.areChecksGreen(p.stateDir, hash));
  assert.ok(state.isDiffValidated(p.stateDir, hash));
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
});

for (const failing of ORDER) {
  test(`SC-05 the stop blocks with the real output of ${failing} when it fails, and runs nothing after it`, async () => {
    const p = makeStopProject((log, tool) => Object.fromEntries(ORDER.map((name) => [name, tool(name, name === failing ? 'fail' : 'ok')])));
    p.edit();
    p.seed();
    const { output } = await runStop(p);
    assert.equal(output.decision, 'block');
    assert.match(output.reason, new RegExp(`${failing} command failed`));
    assert.match(output.reason, new RegExp(`${failing.toUpperCase()}-OUTPUT-MARKER`));
    assert.deepEqual(p.runs(), ORDER.slice(0, ORDER.indexOf(failing) + 1));
    assert.equal(state.isDiffValidated(p.stateDir, p.diffHash()), false);
  });
}

test('SC-09 files changed by a real check need checks and a review of their own: 8 runs, the reason says so, the next stop validates the new diff without running', async () => {
  const p = makeStopProject((log, tool) => ({ ...Object.fromEntries(ORDER.map((name) => [name, tool(name)])), test: tool('test', 'touch', 'a.txt') }));
  p.edit();
  p.seed();
  const preHash = p.diffHash();
  const { output } = await runStop(p);
  assert.equal(output.decision, 'block');
  assert.match(output.reason, NO_VERDICT);
  assert.match(output.reason, /checks change files every time/);
  assert.equal(p.runs().length, 8);
  const postHash = p.diffHash();
  assert.notEqual(preHash, postHash);
  assert.ok(!state.isDiffValidated(p.stateDir, preHash) && !state.isDiffValidated(p.stateDir, postHash));

  p.seed();
  assertValidated(await runStop(p));
  assert.equal(p.runs().length, 8);
  assert.ok(state.isDiffValidated(p.stateDir, postHash));
});

test('EX-06 the real checks of an exempt-only diff change a source file: the stop asks for verdicts', async () => {
  const p = makeStopProject((log, tool) => ({ test: tool('test', 'touch', 'a.txt') }));
  p.touchConfig();
  const { output } = await runStop(p);
  assert.equal(output?.decision, 'block');
  assert.match(output.reason, NO_VERDICT);
});
