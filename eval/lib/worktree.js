'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

const getWorktreesDirectory = (repoRoot) => path.join(repoRoot, 'eval', '.cache', 'worktrees');

function resolveSha(ref, repoRoot = REPO_ROOT) {
  return execFileSync('git', ['rev-parse', `${ref}^{commit}`], { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

// Resolves a ref to its commit and reuses the cached worktree for that sha when present.
function resolveWorktree(ref, repoRoot = REPO_ROOT) {
  const sha = resolveSha(ref, repoRoot);
  const directory = path.join(getWorktreesDirectory(repoRoot), sha);
  if (!fs.existsSync(directory)) {
    execFileSync('git', ['worktree', 'add', '--detach', directory, sha], { cwd: repoRoot, stdio: 'ignore' });
  }
  return { sha, directory };
}

// A plugin of another repository, loaded from its own folder: returns the commit, and whether the folder has uncommitted changes.
function readExternalPlugin(pluginPath, expectedName) {
  let name = null;
  try {
    name = JSON.parse(fs.readFileSync(path.join(pluginPath, '.claude-plugin', 'plugin.json'), 'utf8')).name;
  } catch {
    // reported below
  }
  if (name !== expectedName) throw new Error(`--plugin-path ${pluginPath} is not the folder of the ${expectedName} plugin`);
  const changes = execFileSync('git', ['status', '--porcelain', '--', '.'], { cwd: pluginPath, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return { sha: resolveSha('HEAD', pluginPath), directory: pluginPath, isDirty: changes.trim() !== '' };
}

// Removes every cached worktree and returns the removed directories.
function pruneWorktrees(repoRoot = REPO_ROOT) {
  const worktreesDirectory = getWorktreesDirectory(repoRoot);
  const names = fs.existsSync(worktreesDirectory) ? fs.readdirSync(worktreesDirectory) : [];
  for (const name of names) {
    execFileSync('git', ['worktree', 'remove', '--force', path.join(worktreesDirectory, name)], { cwd: repoRoot, stdio: 'ignore' });
  }
  execFileSync('git', ['worktree', 'prune'], { cwd: repoRoot, stdio: 'ignore' });
  return names.map((name) => path.join(worktreesDirectory, name));
}

module.exports = { readExternalPlugin, resolveWorktree, resolveSha, pruneWorktrees };
