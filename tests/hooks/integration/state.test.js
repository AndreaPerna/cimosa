'use strict';
// lib/state.js against real git (D3). Read-only tests share one repository; tests that change files get their own.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { makeTempDir, git, commitAll, makeProject } = require('../helpers');

const sameDirectory = (a, b) => fs.realpathSync.native(a).toLowerCase() === fs.realpathSync.native(b).toLowerCase();
const makeRepository = () => makeProject({ repo: true });
const makeEmptyRepository = () => {
  const root = makeTempDir();
  git(root, 'init', '-q');
  return root;
};

const shared = makeRepository();
const sharedSubfolder = path.join(shared, 'sub', 'deep');
fs.mkdirSync(sharedSubfolder, { recursive: true });

test('ST-01 git state of a repository with commits', () => {
  const result = state.getGitState(shared);
  assert.ok(result.isRepository && result.hasCommits);
  assert.ok(sameDirectory(result.root, shared));
});

test('ST-02 git state of a repository without commits', () => {
  const result = state.getGitState(makeEmptyRepository());
  assert.ok(result.isRepository);
  assert.equal(result.hasCommits, false);
});

test('ST-03 git state of a non-git directory', () => {
  assert.deepEqual(state.getGitState(makeTempDir()), { isRepository: false, root: null, hasCommits: false });
});

test('ST-04 a subfolder resolves to the repository root, for git state, project root and project key', () => {
  assert.ok(sameDirectory(state.getGitState(sharedSubfolder).root, shared));
  assert.ok(sameDirectory(state.getProjectRoot(sharedSubfolder), shared));
  assert.equal(state.getProjectKey(shared), state.getProjectKey(state.getProjectRoot(shared)));
});

test('ST-04 the project key is identical for a backslash cwd and the forward-slash toplevel that git really reports', () => {
  const toplevel = state.getGitState(shared).root;
  if (process.platform === 'win32') {
    assert.equal(state.getProjectKey(shared.replace(/\//g, '\\')), state.getProjectKey(toplevel.replace(/\\/g, '/')));
    assert.equal(state.getProjectKey(shared.replace(/\//g, '\\')), state.getProjectKey(toplevel));
  }
  assert.equal(state.getProjectKey(shared), state.getProjectKey(state.getProjectRoot(shared)));
});

test('ST-05 the git helper uses the given cwd, not the process cwd', () => {
  assert.notEqual(process.cwd(), shared);
  assert.ok(sameDirectory(state.getGitState(shared).root, shared));
});

// ST-06 (git state on the Cimosa checkout itself) is dropped: it only passes when the plugin is checked out
// as the root of its own repository. ST-01 and ST-04 own the same behavior on a temp repository.

test('ST-07 a non-existing cwd counts as non-git', () => {
  assert.equal(state.getGitState(path.join(os.tmpdir(), 'cimosa-does-not-exist-xyz')).isRepository, false);
});

test('ST-13 the diff hash is deterministic for an unchanged state, changes with content, and lists files in order', () => {
  const root = shared; // ST-13 and ST-14 change the shared repository; the tests after them only read its state
  fs.writeFileSync(path.join(root, 'b.txt'), 'b');
  fs.writeFileSync(path.join(root, 'a2.txt'), 'a2');
  fs.appendFileSync(path.join(root, 'a.txt'), 'more');
  const first = state.getDiffSnapshot(root, null);
  assert.equal(first.hash, state.getDiffSnapshot(root, null).hash);
  assert.ok(!first.isEmpty && first.text.indexOf('a2.txt') < first.text.indexOf('b.txt'));
  fs.writeFileSync(path.join(root, 'b.txt'), 'changed');
  assert.notEqual(first.hash, state.getDiffSnapshot(root, null).hash);
});

test('ST-14 the diff uses baseSha instead of HEAD, and the empty tree without commits', () => {
  const root = shared;
  const base = state.getHeadSha(root);
  fs.writeFileSync(path.join(root, 'c.txt'), 'c');
  commitAll(root, 'second');
  assert.ok(state.getDiffSnapshot(root, null).isEmpty);
  assert.match(state.getDiffSnapshot(root, base).text, /c\.txt/);

  const noCommits = makeEmptyRepository();
  fs.writeFileSync(path.join(noCommits, 'n.txt'), 'n');
  git(noCommits, 'add', 'n.txt');
  assert.match(state.getDiffSnapshot(noCommits, null).text, /n\.txt/);
});

test('ST-15 an unreachable baseSha gives a non-empty diff and a warning', () => {
  const snapshot = state.getDiffSnapshot(shared, 'a'.repeat(40));
  assert.equal(snapshot.isEmpty, false);
  assert.match(snapshot.warning, /unreachable/);
});

test('ST-20 git is never run from the project directory', { skip: process.platform !== 'win32' }, () => {
  const root = makeRepository();
  fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', 'whoami.exe'), path.join(root, 'git.exe'));
  // Changing process.env is safe: node:test runs the tests of a file one after the other.
  const previous = process.env.NoDefaultCurrentDirectoryInExePath;
  delete process.env.NoDefaultCurrentDirectoryInExePath;
  try {
    assert.match(state.getHeadSha(root) ?? '', /^[0-9a-f]{40}$/);
    assert.equal(process.env.NoDefaultCurrentDirectoryInExePath, undefined);
  } finally {
    if (previous !== undefined) process.env.NoDefaultCurrentDirectoryInExePath = previous;
  }
});

test('ST-21 a nested repository is compared without running the programs its configuration names', () => {
  const root = makeRepository();
  const stateDir = makeTempDir();
  state.writeBaseSha(stateDir, state.getHeadSha(root));
  const nested = path.join(root, 'nested');
  fs.mkdirSync(nested);
  git(nested, 'init', '-q');
  fs.writeFileSync(path.join(nested, 'a.txt'), 'one');
  fs.writeFileSync(path.join(nested, '.gitattributes'), '*.txt filter=run diff=run\n');
  commitAll(nested);
  const marker = path.join(makeTempDir(), 'ran').replaceAll('\\', '/');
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

test('ST-24 the review snapshot is empty for an exempt-only diff, and never empty when git cannot list the changes', () => {
  const root = makeProject({ repo: true, config: { level: 'full', commands: {} } });
  const stateDir = makeTempDir();
  fs.appendFileSync(path.join(root, '.cimosa', 'config.json'), ' ');
  assert.equal(state.getReviewSnapshot(root, stateDir, []).isEmpty, true);
  state.writeBaseSha(stateDir, 'f'.repeat(40));
  assert.equal(state.getReviewSnapshot(root, stateDir, []).isEmpty, false);
  assert.equal(state.getReviewSnapshot(makeTempDir(), stateDir, []).isEmpty, false);
});
