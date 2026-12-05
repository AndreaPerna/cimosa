'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

// Resolves a ref to its commit and reuses the cached worktree for that sha when present.
function resolveWorktree(ref, repoRoot = REPO_ROOT) {
  const sha = execFileSync('git', ['rev-parse', `${ref}^{commit}`], { cwd: repoRoot, encoding: 'utf8' }).trim();
  const directory = path.join(repoRoot, 'eval', '.cache', 'worktrees', sha);
  if (!fs.existsSync(directory)) {
    execFileSync('git', ['worktree', 'add', '--detach', directory, sha], { cwd: repoRoot, stdio: 'ignore' });
  }
  return { sha, directory };
}

module.exports = { resolveWorktree };
