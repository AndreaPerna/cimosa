'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const state = require('../../hooks/scripts/lib/state');

const repositoryRoot = path.join(__dirname, '..', '..');
const sameDirectory = (a, b) => fs.realpathSync.native(a).toLowerCase() === fs.realpathSync.native(b).toLowerCase();
const makeTempDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-state-'));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'ignore' });

function makeRepository({ withCommit }) {
  const root = makeTempDirectory();
  git(root, 'init', '-q');
  if (withCommit) {
    fs.writeFileSync(path.join(root, 'a.txt'), 'a');
    git(root, 'add', 'a.txt');
    git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init');
  }
  return root;
}

test('git state (a): repository with commits', () => {
  const root = makeRepository({ withCommit: true });
  const result = state.getGitState(root);
  assert.ok(result.isRepository && result.hasCommits);
  assert.ok(sameDirectory(result.root, root));
});

test('git state (b): repository without commits', () => {
  const root = makeRepository({ withCommit: false });
  const result = state.getGitState(root);
  assert.ok(result.isRepository);
  assert.equal(result.hasCommits, false);
});

test('git state (c): non-git directory', () => {
  const result = state.getGitState(makeTempDirectory());
  assert.deepEqual(result, { isRepository: false, root: null, hasCommits: false });
});

test('git state (d): subfolder resolves to the repository root', () => {
  const root = makeRepository({ withCommit: true });
  const subfolder = path.join(root, 'sub', 'deep');
  fs.mkdirSync(subfolder, { recursive: true });
  assert.ok(sameDirectory(state.getGitState(subfolder).root, root));
  assert.ok(sameDirectory(state.getProjectRoot(subfolder), root));
});

test('git helper uses the given cwd, not the process cwd', () => {
  const root = makeRepository({ withCommit: true });
  assert.notEqual(process.cwd(), root);
  assert.ok(sameDirectory(state.getGitState(root).root, root));
});

test('git state on the Cimosa repository itself', () => {
  const result = state.getGitState(path.join(repositoryRoot, 'hooks'));
  assert.ok(result.isRepository && result.hasCommits);
  assert.ok(sameDirectory(result.root, repositoryRoot));
});

test('non-existing cwd is treated as non-git', () => {
  assert.equal(state.getGitState(path.join(os.tmpdir(), 'cimosa-does-not-exist-xyz')).isRepository, false);
});

test('state directory is per project under CLAUDE_PLUGIN_DATA', () => {
  const env = { CLAUDE_PLUGIN_DATA: path.join(os.tmpdir(), 'data') };
  const first = state.resolveStateDir('/proj/one', env);
  const second = state.resolveStateDir('/proj/two', env);
  assert.equal(first.warning, null);
  assert.ok(first.dir.startsWith(path.join(env.CLAUDE_PLUGIN_DATA, 'state')));
  assert.notEqual(first.dir, second.dir);
  assert.equal(first.dir, state.resolveStateDir('/proj/one', env).dir);
});

test('diff files live in <state>/diffs/<hash>.diff', () => {
  const stateDir = path.join(os.tmpdir(), 's');
  assert.equal(state.getDiffFilePath(stateDir, 'abc'), path.join(stateDir, 'diffs', 'abc.diff'));
});

test('missing CLAUDE_PLUGIN_DATA disables state with a warning', () => {
  const result = state.resolveStateDir('/proj/one', {});
  assert.equal(result.dir, null);
  assert.equal(result.warning, state.MISSING_DATA_DIR_WARNING);
});

test('project key is identical for backslash cwd and forward-slash git toplevel', () => {
  const root = makeRepository({ withCommit: true });
  const gitToplevel = state.getGitState(root).root.replace(/\\/g, '/');
  assert.equal(state.getProjectKey(root.replace(/\//g, '\\')),state.getProjectKey(gitToplevel));
  assert.equal(state.getProjectKey(root), state.getProjectKey(state.getProjectRoot(root)));
});

test('diffHash is deterministic for an unchanged state and changes with content', () => {
  const root = makeRepository({ withCommit: true });
  fs.writeFileSync(path.join(root, 'b.txt'), 'b');
  fs.writeFileSync(path.join(root, 'a2.txt'), 'a2');
  fs.appendFileSync(path.join(root, 'a.txt'), 'more');
  const first = state.getDiffSnapshot(root, null);
  assert.equal(first.hash, state.getDiffSnapshot(root, null).hash);
  assert.ok(!first.isEmpty && first.text.indexOf('a2.txt') < first.text.indexOf('b.txt'));
  fs.writeFileSync(path.join(root, 'b.txt'), 'changed');
  assert.notEqual(first.hash, state.getDiffSnapshot(root, null).hash);
});

test('diff uses baseSha instead of HEAD, and the empty tree without commits', () => {
  const root = makeRepository({ withCommit: true });
  const base = state.getHeadSha(root);
  fs.writeFileSync(path.join(root, 'c.txt'), 'c');
  git(root, 'add', 'c.txt');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'second');
  assert.ok(state.getDiffSnapshot(root, null).isEmpty);
  assert.match(state.getDiffSnapshot(root, base).text, /c\.txt/);

  const noCommits = makeRepository({ withCommit: false });
  fs.writeFileSync(path.join(noCommits, 'n.txt'), 'n');
  git(noCommits, 'add', 'n.txt');
  assert.match(state.getDiffSnapshot(noCommits, null).text, /n\.txt/);
});

test('unreachable baseSha is non-empty and warns', () => {
  const root = makeRepository({ withCommit: true });
  const snapshot = state.getDiffSnapshot(root, 'a'.repeat(40));
  assert.equal(snapshot.isEmpty, false);
  assert.match(snapshot.warning, /unreachable/);
});

test('sensitive files never appear in the diff', () => {
  const root = makeRepository({ withCommit: true });
  fs.writeFileSync(path.join(root, '.env'), 'SECRET=tracked');
  git(root, 'add', '-f', '.env');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'env');
  fs.writeFileSync(path.join(root, '.env'), 'SECRET=modified-value');
  fs.writeFileSync(path.join(root, 'server.key'), 'PRIVATE-KEY-DATA');
  fs.writeFileSync(path.join(root, 'visible.txt'), 'ok');
  const { text } = state.getDiffSnapshot(root, null);
  assert.ok(!/modified-value|PRIVATE-KEY-DATA|server\.key|\.env/.test(text));
  assert.match(text, /visible\.txt/);
});

test('baseSha helpers round-trip and treat garbage as absent', () => {
  const stateDir = path.join(makeTempDirectory(), 'state');
  assert.equal(state.readBaseSha(stateDir), null);
  state.writeBaseSha(stateDir, 'b'.repeat(40));
  assert.equal(state.readBaseSha(stateDir), 'b'.repeat(40));
  fs.writeFileSync(path.join(stateDir, 'base-sha'), 'garbage');
  assert.equal(state.readBaseSha(stateDir), null);
});

test('verdicts are one atomic file per hash and agent type; corrupt JSON reads as absent', () => {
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

test('diff file is written once and never overwritten', () => {
  const stateDir = path.join(makeTempDirectory(), 'state');
  const file = state.writeDiffFileIfAbsent(stateDir, 'abc', 'first');
  assert.equal(file, state.getDiffFilePath(stateDir, 'abc'));
  state.writeDiffFileIfAbsent(stateDir, 'abc', 'second');
  assert.equal(fs.readFileSync(file, 'utf8'), 'first');
});
