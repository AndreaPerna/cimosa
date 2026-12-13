'use strict';
// The stop hook where git or the state directory cannot be used as usual, and where the starting point must not move.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { decideProject, runStopChecks } = require('../../../hooks/scripts/stop');
const { git, commitAll, makeStopProject, stubExecute, runStop } = require('../helpers');

test('SC-12 without a data directory or outside git the checks always run, with a warning', async () => {
  const p = makeStopProject();
  p.edit();
  const noData = await runStop(p, { env: {} });
  assert.equal(noData.output, null);
  assert.match(noData.stderr, /CLAUDE_PLUGIN_DATA/);
  assert.deepEqual(p.runs(), ['lint', 'test']);

  const outside = makeStopProject(undefined, { repo: false });
  assert.match((await runStop(outside)).stderr, /not a git repository/);
  assert.deepEqual(outside.runs(), ['lint', 'test']);
});

test('SC-13 stop works in an unborn repository with changes', async () => {
  const unborn = makeStopProject(undefined, { repo: false });
  git(unborn.root, 'init', '-q');
  unborn.write('a.txt', 'a\n');
  state.writeBaseSha(unborn.stateDir, state.EMPTY_TREE_SHA);
  const tracking = unborn.tracking();
  unborn.seed('PASS', tracking.review.hash);
  const runner = stubExecute();
  const config = { commands: { lint: 'run lint', test: 'run test' }, testPaths: [] };
  assert.equal(await runStopChecks({}, config, tracking, [], runner.execute), null);
  assert.deepEqual(runner.calls, ['run lint', 'run test']);
  assert.ok(state.isDiffValidated(unborn.stateDir, tracking.snapshot.hash));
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
});

test('SG-03 a commit that differs from the checked files does not become the new starting point', () => {
  const p = makeStopProject();
  const base = state.readBaseSha(p.stateDir);
  p.edit('unchecked\n');
  commitAll(p.root, 'unchecked');
  fs.writeFileSync(path.join(p.root, 'a.txt'), 'checked\n');
  assert.equal(state.advanceBaseSha(p.root, p.stateDir), base);
  assert.equal(state.readBaseSha(p.stateDir), base);

  fs.writeFileSync(path.join(p.root, 'a.txt'), 'checked\n');
  commitAll(p.root, 'checked');
  p.write('b.txt', 'b\n');
  assert.equal(state.advanceBaseSha(p.root, p.stateDir), state.getHeadSha(p.root));
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
});
