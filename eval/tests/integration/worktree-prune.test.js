'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pruneWorktrees, resolveWorktree } = require('../../lib/worktree');

test('prune removes the cached worktrees and leaves the repository clean', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-prune-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo, encoding: 'utf8' }).trim();
  git('init', '-q');
  fs.writeFileSync(path.join(repo, '.gitignore'), 'eval/.cache/\n');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
  git('add', '-A');
  git('commit', '-q', '-m', 'c');
  const { directory } = resolveWorktree('HEAD', repo);
  assert.equal(git('status', '--porcelain'), '');
  assert.deepEqual(pruneWorktrees(repo), [directory]);
  assert.equal(fs.existsSync(directory), false);
  assert.equal(git('worktree', 'list').split('\n').length, 1);
});
