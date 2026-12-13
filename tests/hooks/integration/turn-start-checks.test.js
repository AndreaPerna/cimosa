'use strict';
// When the checks of the stop hook run after a turn, against real git, in process (stub runner: 2 calls per run, lint and test).
// One repository is shared, see turn-start.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { makeStopProject, makeScoper, stubExecute } = require('../helpers');

const { scope } = makeScoper(makeStopProject());
const NOT_VALIDATED = /NOT validated/;
const assertOnlyWarns = (output) => {
  assert.equal(output?.decision, undefined);
  assert.match(output?.systemMessage || '', NOT_VALIDATED);
};

test('TS-01 a turn without changes runs nothing and only warns about pending work', async () => {
  const s = scope();
  s.write('a.txt');
  s.prompt();
  assertOnlyWarns(await s.stop({ last_assistant_message: 'an answer' }));
  assert.equal(s.runner.calls.length, 0);
  assert.equal(state.isDiffValidated(s.stateDir, state.takeDiffSnapshot(s.root, s.stateDir).snapshot.hash), false);
});

test('TS-02 a turn that writes only documents runs nothing, and is silent without other pending work', async () => {
  const s = scope();
  s.prompt();
  s.write('HANDOFF.md');
  assert.equal(await s.stop(), null);
  s.write('a.txt');
  s.prompt();
  s.write('HANDOFF.md', 'again\n');
  assertOnlyWarns(await s.stop());
  assert.equal(s.runner.calls.length, 0);
});

test('TS-05 pending work is checked whole at the next turn that changes code', async () => {
  const s = scope();
  s.write('a.txt');
  s.prompt();
  assertOnlyWarns(await s.stop());
  s.prompt();
  s.write('b.js');
  s.passReview();
  assert.equal(await s.stop(), null);
  assert.equal(s.runner.calls.length, 2);
  const { snapshot } = state.takeDiffSnapshot(s.root, s.stateDir);
  assert.ok(snapshot.text.includes('a.txt') && snapshot.text.includes('b.js'), 'the review covers the pending file too');
  assert.ok(state.isDiffValidated(s.stateDir, snapshot.hash));
});

test('TS-06 validated uncommitted work gives no warning after a later document edit', async () => {
  const s = scope();
  s.prompt();
  s.write('a.txt');
  s.passReview();
  assert.equal(await s.stop(), null);
  s.prompt();
  s.write('notes.md');
  assert.equal(await s.stop(), null);
  assert.equal(s.runner.calls.length, 2);
});

test('TS-07 after a release on a repeated failure, questions do not run the checks again', async () => {
  const s = scope(undefined, { runner: stubExecute(1) });
  s.prompt();
  s.write('a.txt');
  assert.equal((await s.stop()).decision, 'block');
  assertOnlyWarns(await s.stop({ stop_hook_active: true }));
  assert.equal(s.runner.calls.length, 2);
  s.prompt();
  assertOnlyWarns(await s.stop());
  assertOnlyWarns(await s.stop());
  assert.equal(s.runner.calls.length, 2);
});

test('TS-09 the turn stays open while a subagent is running', async () => {
  const s = scope();
  s.prompt();
  assert.equal(await s.stop({ background_tasks: [{ type: 'subagent', status: 'running', id: 'x', agent_type: 'other' }] }), null);
  s.write('a.txt');
  s.prompt();
  assert.equal((await s.stop()).decision, 'block');
  assert.equal(s.runner.calls.length, 2);
});

test('TS-10 each session has its own turn, and without a recorded turn the checks run', async () => {
  const s = scope();
  s.write('a.txt');
  s.prompt({ session_id: 's2' });
  assert.equal((await s.stop()).decision, 'block');
  assert.equal(s.runner.calls.length, 2);
  assertOnlyWarns(await s.stop({ session_id: 's2' }));
  assert.equal(s.runner.calls.length, 2);
  assert.equal((await s.stop({ session_id: undefined })).decision, 'block');
});

test('TS-11 an unknown or unreachable baseSha never skips the checks', async () => {
  for (const breakBase of [
    (stateDir) => fs.rmSync(path.join(stateDir, 'base-sha')),
    (stateDir) => state.writeBaseSha(stateDir, 'f'.repeat(40)),
  ]) {
    const s = scope();
    s.write('a.txt');
    breakBase(s.stateDir);
    s.prompt();
    assert.equal((await s.stop()).decision, 'block');
    assert.equal(s.runner.calls.length, 2);
  }
});
