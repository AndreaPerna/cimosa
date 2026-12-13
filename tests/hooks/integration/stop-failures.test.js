'use strict';
// The stop hook where git or the state directory cannot be used as usual, and where the starting point must not move.
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../../hooks/scripts/lib/state');
const { decideProject } = require('../../../hooks/scripts/stop');
const { git, commitAll, makeStopProject, stubExecute, runStop, assertValidated, NO_VERDICT } = require('../helpers');

test('SC-12 without a data directory or outside git the checks always run, with a warning', async () => {
  const p = makeStopProject();
  p.edit();
  const noData = await runStop(p, { env: {} });
  assert.equal(noData.output, null);
  assert.match(noData.stderr, /CLAUDE_PLUGIN_DATA/);
  assert.deepEqual(p.runs(), ['lint', 'test']);
  // Nothing is remembered without a state directory: the same files are checked again.
  assert.equal((await runStop(p, { env: {} })).output, null);
  assert.deepEqual(p.runs(), ['lint', 'test', 'lint', 'test']);

  const outside = makeStopProject(undefined, { repo: false });
  assert.match((await runStop(outside)).stderr, /not a git repository/);
  assert.deepEqual(outside.runs(), ['lint', 'test']);
});

test('SC-13 stop works in an unborn repository with changes', async () => {
  const unborn = makeStopProject(undefined, { repo: false });
  git(unborn.root, 'init', '-q');
  unborn.write('a.txt', 'a\n');
  state.writeBaseSha(unborn.stateDir, state.EMPTY_TREE_SHA);
  const hash = unborn.diffHash();
  unborn.seed();
  const runner = stubExecute();
  assertValidated(await runStop(unborn, { execute: runner.execute }));
  assert.deepEqual(runner.calls, [unborn.log('lint'), unborn.log('test')]);
  assert.ok(state.isDiffValidated(unborn.stateDir, hash));
});

test('SG-02 a diff that git cannot compute blocks, then releases as not validated, and is never validated', async () => {
  const p = makeStopProject();
  p.edit();
  git(p.root, 'config', 'diff.algorithm', 'bogus');
  const failedHash = p.tracking().snapshot.hash;
  const blocked = await decideProject({ cwd: p.root }, p.root, p.env);
  assert.equal(blocked.decision, 'block');
  assert.match(blocked.reason, /git cannot compute the changes/);
  const released = await decideProject({ cwd: p.root, stop_hook_active: true }, p.root, p.env);
  assert.equal(released.decision, undefined);
  assert.match(released.systemMessage, /NOT validated[\s\S]*git cannot compute/);
  assert.equal(state.isDiffValidated(p.stateDir, failedHash), false);
  git(p.root, 'config', '--unset', 'diff.algorithm');
  const repaired = await runStop(p, { execute: stubExecute().execute });
  assert.equal(repaired.output?.decision, 'block');
  assert.match(repaired.output.reason, NO_VERDICT);
  assert.equal(state.isDiffValidated(p.stateDir, p.diffHash()), false);
});

test('SG-03 a commit that differs from the checked files does not become the new starting point', async () => {
  const p = makeStopProject();
  const base = state.readBaseSha(p.stateDir);
  p.edit('unchecked\n');
  commitAll(p.root, 'unchecked');
  p.write('a.txt', 'checked\n');
  p.seed();
  const runner = stubExecute();
  assertValidated(await runStop(p, { execute: runner.execute }));
  assert.equal(state.readBaseSha(p.stateDir), base);
  assert.equal(runner.calls.length, 2);
  assertValidated(await runStop(p, { execute: runner.execute }));
  assert.equal(runner.calls.length, 2, 'the checks are cached green for the same files');

  // The checked files are gone: the same stop blocks again and runs the checks again.
  git(p.root, 'checkout', '--', 'a.txt');
  assert.equal((await runStop(p, { execute: runner.execute })).output?.decision, 'block');
  assert.equal(runner.calls.length, 4);

  p.write('a.txt', 'checked\n');
  commitAll(p.root, 'checked');
  p.write('b.txt', 'b\n');
  p.seed();
  assertValidated(await runStop(p, { execute: runner.execute }));
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
});
