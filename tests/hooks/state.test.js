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
  // Elsewhere a backslash is an ordinary character of the name, not a separator.
  if (process.platform === 'win32') assert.equal(state.getProjectKey(root.replace(/\//g, '\\')), state.getProjectKey(gitToplevel));
  assert.equal(state.getProjectKey(root), state.getProjectKey(state.getProjectRoot(root)));
});

test('a file with more than 2000 changed lines is listed with its counts instead of its hunks', () => {
  const root = makeRepository({ withCommit: true });
  fs.appendFileSync(path.join(root, 'a.txt'), 'TRACKED-LINE\n'.repeat(2001));
  fs.writeFileSync(path.join(root, 'big.txt'), 'UNTRACKED-LINE\n'.repeat(2001));
  fs.writeFileSync(path.join(root, 'small.txt'), 'small\n');
  const { text } = state.getDiffSnapshot(root, null);
  assert.doesNotMatch(text, /TRACKED-LINE|UNTRACKED-LINE/);
  assert.match(text, /a\.txt: \+2001 -1 .*working tree/);
  assert.match(text, /big\.txt: \+2001 -0 .*working tree/);
  assert.match(text, /untracked: small\.txt\nsmall\n/);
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
  assert.match(text, /2 sensitive files changed/);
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

const commitAll = (root) => {
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'x');
};

test('git is never run from the project directory', { skip: process.platform !== 'win32' }, () => {
  const root = makeRepository({ withCommit: true });
  fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', 'whoami.exe'), path.join(root, 'git.exe'));
  const previous = process.env.NoDefaultCurrentDirectoryInExePath;
  delete process.env.NoDefaultCurrentDirectoryInExePath;
  try {
    assert.match(state.getHeadSha(root) ?? '', /^[0-9a-f]{40}$/);
    assert.equal(process.env.NoDefaultCurrentDirectoryInExePath, undefined);
  } finally {
    if (previous !== undefined) process.env.NoDefaultCurrentDirectoryInExePath = previous;
  }
});

test('a nested repository is compared without running the programs its configuration names', () => {
  const root = makeRepository({ withCommit: true });
  const stateDir = makeTempDirectory();
  state.writeBaseSha(stateDir, state.getHeadSha(root));
  const nested = path.join(root, 'nested');
  fs.mkdirSync(nested);
  git(nested, 'init', '-q');
  fs.writeFileSync(path.join(nested, 'a.txt'), 'one');
  fs.writeFileSync(path.join(nested, '.gitattributes'), '*.txt filter=run diff=run\n');
  commitAll(nested);
  const marker = path.join(makeTempDirectory(), 'ran').replaceAll('\\', '/');
  const program = `echo x >> "${marker}"; cat`;
  for (const key of ['core.fsmonitor', 'diff.external', 'filter.run.clean', 'diff.run.textconv']) git(nested, 'config', key, program);

  const readHash = () => state.getCodeSnapshot(root, stateDir, []).hash;
  const hashes = [readHash()];
  fs.writeFileSync(path.join(nested, 'a.txt'), 'two');
  hashes.push(readHash());
  fs.writeFileSync(path.join(nested, 'new.txt'), 'new');
  hashes.push(readHash());
  fs.rmSync(path.join(nested, 'a.txt'));
  hashes.push(readHash());
  assert.equal(new Set(hashes).size, 4);
  assert.equal(readHash(), hashes[3]);
  assert.ok(!fs.existsSync(marker), 'a configured program ran');
});

test('the diff shows where an untracked link points, never what is behind it', (context) => {
  const root = makeRepository({ withCommit: true });
  const outside = makeTempDirectory();
  fs.writeFileSync(path.join(outside, 'private.txt'), 'OUTSIDE-CONTENT');
  fs.writeFileSync(path.join(root, '.env'), 'SECRET-CONTENT');
  fs.symlinkSync(outside, path.join(root, 'linked'), 'junction');
  assert.doesNotMatch(state.getDiffSnapshot(root, null).text, /OUTSIDE-CONTENT|SECRET-CONTENT/);
  try {
    fs.symlinkSync('.env', path.join(root, 'notes.txt'));
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    context.skip('file symlinks need a privilege on this machine');
    return;
  }
  const { text } = state.getDiffSnapshot(root, null);
  assert.match(text, /untracked: notes\.txt\nlink to \.env\n/);
  assert.doesNotMatch(text, /SECRET-CONTENT/);
});

test('untracked names with leading spaces are read as they are, and start on their own line', () => {
  const root = makeRepository({ withCommit: true });
  fs.appendFileSync(path.join(root, 'a.txt'), 'more');
  fs.writeFileSync(path.join(root, ' spaced.txt'), 'SPACED-CONTENT');
  const snapshot = state.getDiffSnapshot(root, null);
  assert.ok(snapshot.isReliable);
  assert.match(snapshot.text, /^untracked:  spaced\.txt\nSPACED-CONTENT$/m);
});
