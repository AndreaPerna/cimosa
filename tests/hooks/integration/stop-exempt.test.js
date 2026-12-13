'use strict';
// The stop checks on exempt-only diffs, on files that change while the checks run, and in a repository without commits.
// The runner is a stub (it can change files, as a fixer would), so only the git state is real.
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../../hooks/scripts/lib/state');
const { runStopChecks } = require('../../../hooks/scripts/stop');
const { makeStopProject, stubExecute, NO_VERDICT } = require('../helpers');

const config = { commands: { lint: 'run lint', test: 'run test' }, testPaths: [] };

test('EX-01 an exempt-only diff is validated without verdicts, and baseSha advances', async () => {
  const p = makeStopProject();
  p.touchConfig();
  const tracking = p.tracking();
  const runner = stubExecute();
  assert.equal(await runStopChecks({}, config, tracking, [], runner.execute), null);
  assert.deepEqual(runner.calls, ['run lint', 'run test']);
  assert.ok(state.isDiffValidated(p.stateDir, tracking.snapshot.hash));
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
});

test('SC-09 EX-06 GT-18 files changed while the checks run need checks and a review of their own, also for an exempt-only diff; the next stop validates the new diff without checking again', async () => {
  const p = makeStopProject();
  p.touchConfig();
  const tracking = p.tracking();
  const preHash = tracking.snapshot.hash;
  p.seed('PASS', tracking.review.hash);
  const fixer = stubExecute();
  const changingExecute = async (command) => {
    p.edit('changed\n');
    return fixer.execute(command);
  };
  const warnings = [];
  const blocked = await runStopChecks({}, config, tracking, warnings, changingExecute);
  assert.equal(blocked.kind, 'verdictMissing');
  assert.match(blocked.reason, NO_VERDICT);
  assert.match(warnings.join('\n'), /checks change files every time/);
  assert.deepEqual(fixer.calls, ['run lint', 'run test', 'run lint', 'run test']);
  const postHash = tracking.snapshot.hash;
  assert.notEqual(preHash, postHash);
  assert.ok(!state.isDiffValidated(p.stateDir, preHash) && !state.isDiffValidated(p.stateDir, postHash));

  p.seed('PASS', tracking.review.hash);
  const again = stubExecute(1);
  assert.equal(await runStopChecks({}, config, tracking, [], again.execute), null);
  assert.deepEqual(again.calls, []);
  assert.ok(state.isDiffValidated(p.stateDir, postHash));
});
