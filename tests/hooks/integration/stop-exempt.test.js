'use strict';
// The stop checks on exempt-only diffs, on files that change while the checks run, and in a repository without commits.
// The runner is a stub (it can change files, as a fixer would), so only the git state is real.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { git, commitAll, makeStopProject, makeScoper, stubExecute, runStop, assertValidated, NO_VERDICT } = require('../helpers');

// Each kind of exempt-only change goes through the stop: the checks run, no verdict is needed, the diff is validated and baseSha advances.
const exemptChanges = {
  tracked: (p) => p.touchConfig(),
  untracked: (p) => ['.vscode/extensions.json', '.editorconfig', '.prettierignore', 'città x/.editorconfig'].forEach((file) => p.write(file)),
  committed: (p) => {
    p.touchConfig();
    commitAll(p.root, 'config');
  },
  deleted: (p) => {
    p.write('sub dir/.prettierignore');
    commitAll(p.root, 'add');
    state.writeBaseSha(p.stateDir, state.getHeadSha(p.root));
    fs.rmSync(path.join(p.root, 'sub dir', '.prettierignore'));
  },
};
for (const [kind, change] of Object.entries(exemptChanges)) {
  test(`EX-01 an exempt-only diff (${kind}) is validated without verdicts, and baseSha advances`, async () => {
    const p = makeStopProject();
    change(p);
    const hash = p.diffHash();
    const runner = stubExecute();
    assertValidated(await runStop(p, { execute: runner.execute }), kind);
    assert.equal(runner.calls.length, 2, `${kind}: the checks ran`);
    assert.ok(state.isDiffValidated(p.stateDir, hash), kind);
    assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root), kind);
  });
}

test('SC-09 EX-06 GT-18 files changed while the checks run need checks and a review of their own, also for an exempt-only diff; the next stop validates the new diff without checking again', async () => {
  const p = makeStopProject();
  p.touchConfig();
  const preHash = p.diffHash();
  p.seed();
  const fixer = stubExecute();
  const changingExecute = async (command) => {
    p.edit('changed\n');
    return fixer.execute(command);
  };
  const blocked = (await runStop(p, { execute: changingExecute })).output;
  assert.equal(blocked.decision, 'block');
  assert.match(blocked.reason, NO_VERDICT);
  assert.match(blocked.reason, /checks change files every time/);
  assert.deepEqual(fixer.calls, [p.log('lint'), p.log('test'), p.log('lint'), p.log('test')]);
  const postHash = p.diffHash();
  assert.notEqual(preHash, postHash);
  assert.ok(!state.isDiffValidated(p.stateDir, preHash) && !state.isDiffValidated(p.stateDir, postHash));

  p.seed();
  const again = stubExecute(1);
  assertValidated(await runStop(p, { execute: again.execute }));
  assert.deepEqual(again.calls, []);
  assert.ok(state.isDiffValidated(p.stateDir, postHash));
});

test('EX-02 an exempt-only diff still blocks on a failing check', async () => {
  const p = makeStopProject();
  p.touchConfig();
  const { output } = await runStop(p, { execute: stubExecute(1).execute });
  assert.equal(output.decision, 'block');
  assert.match(output.reason, /^The lint command failed/);
});

test('EX-04 a tracked sensitive file changing next to an exempt one makes the stop ask for verdicts', async () => {
  const p = makeStopProject();
  p.write('server.key', 'a');
  commitAll(p.root, 'key');
  state.writeBaseSha(p.stateDir, state.getHeadSha(p.root));
  p.write('server.key', 'b');
  p.touchConfig();
  const { output } = await runStop(p, { execute: stubExecute().execute });
  assert.match(output?.reason ?? '', NO_VERDICT);
});

test('EX-05 a source file renamed to an exempt name still needs verdicts, uncommitted and committed', async () => {
  const p = makeStopProject();
  const runner = stubExecute();
  git(p.root, 'mv', 'a.txt', '.editorconfig');
  assert.match((await runStop(p, { execute: runner.execute })).output?.reason ?? '', NO_VERDICT, 'uncommitted');
  commitAll(p.root, 'rename');
  assert.match((await runStop(p, { execute: runner.execute })).output?.reason ?? '', NO_VERDICT, 'committed');
});

test('EX-07 an exempt-only diff with an unreachable baseSha still needs verdicts', async () => {
  const p = makeStopProject();
  p.touchConfig();
  state.writeBaseSha(p.stateDir, 'f'.repeat(40));
  const { output } = await runStop(p, { execute: stubExecute().execute });
  assert.match(output?.reason ?? '', NO_VERDICT);
});

test('GT-18 verdicts recorded for an empty review never cover source files that the checks change', async () => {
  const p = makeStopProject();
  p.write('NOTES.md');
  p.seed();
  const fixer = stubExecute();
  const changingExecute = async (command) => {
    p.edit('x');
    return fixer.execute(command);
  };
  const { output } = await runStop(p, { execute: changingExecute });
  assert.equal(output?.decision, 'block');
  assert.match(output.reason, NO_VERDICT);
});
