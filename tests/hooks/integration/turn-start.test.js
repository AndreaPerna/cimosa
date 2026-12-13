'use strict';
// turn-start against real git, in process: what the turn record and the code snapshot say about a turn, and that the stop runs (or not) because of it.
// One repository is shared: every test resets its files and has its own data directory. The checks are a stub runner (2 calls per run: lint, test).
// The decisions of a turn without changes, a document-only turn, sessions and open turns are in turn-start-checks.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { commitAll, makeStopProject, makeScoper } = require('../helpers');

const { scope } = makeScoper(makeStopProject());
const NOT_VALIDATED = /NOT validated/;

test('TS-03 a turn that changes code, agent instructions or the plugin config changes the code snapshot and runs the checks; documents do not', async () => {
  const changes = {
    'tracked file': (s) => s.write('a.txt'),
    'new file': (s) => s.write('new.js'),
    'agent instructions': (s) => s.write('CLAUDE.md'),
    'editor config': (s) => s.write('.editorconfig'),
    'plugin config': (s) => fs.appendFileSync(path.join(s.root, '.cimosa', 'config.json'), ' '),
  };
  for (const [name, change] of Object.entries(changes)) {
    const s = scope();
    s.prompt();
    const started = s.turnHash();
    change(s);
    assert.notEqual(s.codeHash(), started, name);
    await s.stop();
    assert.equal(s.runner.calls.length, 2, `${name} runs the checks`);
  }
  const s = scope();
  s.prompt();
  const started = s.turnHash();
  s.write('HANDOFF.md');
  assert.equal(s.codeHash(), started, 'a document');
});

test('TS-04 committed changes of the turn are checked; committing earlier pending work is not a change', async () => {
  const s = scope();
  s.prompt();
  s.write('a.txt');
  commitAll(s.root, 'turn');
  assert.equal((await s.stop()).decision, 'block');
  assert.equal(s.runner.calls.length, 2);

  const pending = scope();
  pending.write('a.txt');
  pending.prompt();
  commitAll(pending.root, 'pending');
  const output = await pending.stop();
  assert.equal(output.decision, undefined);
  assert.match(output.systemMessage, NOT_VALIDATED);
  assert.equal(pending.runner.calls.length, 0);
});

test('TS-08 a prompt that arrives before the turn is closed does not hide its changes', async () => {
  const s = scope();
  s.prompt();
  s.write('a.txt');
  s.prompt();
  assert.equal((await s.stop()).decision, 'block');
  s.prompt();
  assert.equal((await s.stop()).decision, 'block');
});

test('TS-12 the prompt records a starting point when there is none, so later commits are reviewed', async () => {
  const s = scope();
  fs.rmSync(path.join(s.stateDir, 'base-sha'));
  const head = state.getHeadSha(s.root);
  s.prompt();
  assert.equal(state.readBaseSha(s.stateDir), head);
  s.write('a.txt');
  commitAll(s.root, 'later');
  assert.match((await s.stop()).reason, /No verdict/);
});
