'use strict';
// The parts of lib/state.js that touch files only; the git parts are in integration/state.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { makeTempDirectory } = require('./fixtures');

test('ST-08 the state directory is per project under CLAUDE_PLUGIN_DATA, stable for one project', () => {
  const env = { CLAUDE_PLUGIN_DATA: path.join(os.tmpdir(), 'data') };
  const first = state.resolveStateDir('/proj/one', env);
  const second = state.resolveStateDir('/proj/two', env);
  assert.equal(first.warning, null);
  assert.ok(first.dir.startsWith(path.join(env.CLAUDE_PLUGIN_DATA, 'state')));
  assert.notEqual(first.dir, second.dir);
  assert.equal(first.dir, state.resolveStateDir('/proj/one', env).dir);
});

test('ST-09 diff files live in <state>/diffs/<hash>.diff', () => {
  const stateDir = path.join(os.tmpdir(), 's');
  assert.equal(state.getDiffFilePath(stateDir, 'abc'), path.join(stateDir, 'diffs', 'abc.diff'));
});

test('ST-10 a missing CLAUDE_PLUGIN_DATA disables state with a warning', () => {
  const result = state.resolveStateDir('/proj/one', {});
  assert.equal(result.dir, null);
  assert.equal(result.warning, state.MISSING_DATA_DIR_WARNING);
});

// Elsewhere a backslash is an ordinary character of the name, not a separator.
test('ST-11 the project key is the same for a backslash cwd and a forward-slash toplevel', { skip: process.platform !== 'win32' }, () => {
  const root = makeTempDirectory();
  assert.equal(state.getProjectKey(root.replace(/\//g, '\\')), state.getProjectKey(root.replace(/\\/g, '/')));
});

test('ST-17 baseSha helpers round-trip and treat garbage as absent', () => {
  const stateDir = path.join(makeTempDirectory(), 'state');
  assert.equal(state.readBaseSha(stateDir), null);
  state.writeBaseSha(stateDir, 'b'.repeat(40));
  assert.equal(state.readBaseSha(stateDir), 'b'.repeat(40));
  fs.writeFileSync(path.join(stateDir, 'base-sha'), 'garbage');
  assert.equal(state.readBaseSha(stateDir), null);
});

test('ST-18 verdicts are one atomic file per hash and agent type; corrupt JSON reads as absent', () => {
  const stateDir = path.join(makeTempDirectory(), 'state');
  state.writeVerdict(stateDir, 'h1', 'cimosa:anti-cheat-judge', { verdict: 'PASS' });
  state.writeVerdict(stateDir, 'h1', 'cimosa:reviewer-tests', { verdict: 'FAIL' });
  assert.deepEqual(state.readVerdict(stateDir, 'h1', 'cimosa:anti-cheat-judge'), { verdict: 'PASS' });
  assert.deepEqual(state.readVerdict(stateDir, 'h1', 'cimosa:reviewer-tests'), { verdict: 'FAIL' });
  assert.equal(state.readVerdict(stateDir, 'h2', 'cimosa:anti-cheat-judge'), null);
  const verdictDir = path.join(stateDir, 'verdicts', 'h1');
  assert.ok(!fs.readdirSync(verdictDir).some((name) => name.endsWith('.tmp')));
  fs.writeFileSync(path.join(verdictDir, 'cimosa_reviewer-tests.json'), '{broken');
  assert.equal(state.readVerdict(stateDir, 'h1', 'cimosa:reviewer-tests'), null);
});

test('ST-19 a diff file is written once and never overwritten', () => {
  const stateDir = path.join(makeTempDirectory(), 'state');
  const file = state.writeDiffFileIfAbsent(stateDir, 'abc', 'first');
  assert.equal(file, state.getDiffFilePath(stateDir, 'abc'));
  state.writeDiffFileIfAbsent(stateDir, 'abc', 'second');
  assert.equal(fs.readFileSync(file, 'utf8'), 'first');
});
