'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_WORK_ROOT = path.join(os.tmpdir(), 'cimosa-eval');
const PLUGIN_CONFIGS = ['lite', 'full'];
const EVAL_IDENTITY = { name: 'eval', email: 'eval@localhost' };

// Nobody looks at the plan preview in a headless run: without planPreview false it would open the browser of who runs the eval.
const CIMOSA_CONFIG_BY_LEVEL = {
  lite: { level: 'lite', planPreview: false },
  full: {
    level: 'full',
    planPreview: false,
    commands: { lint: 'node scripts/check.js', test: 'node --test tests/' },
    testPaths: ['tests/**'],
  },
};

function isInside(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function assertWorkRootOutsideRepository(workRoot, repoRoot) {
  if (isInside(repoRoot, workRoot)) {
    throw new Error(`work root "${workRoot}" must be outside the repository "${repoRoot}"`);
  }
}

function writeStringConfig(workDirectory, config) {
  if (!PLUGIN_CONFIGS.includes(config)) return;
  fs.mkdirSync(path.join(workDirectory, '.cimosa'), { recursive: true });
  fs.writeFileSync(path.join(workDirectory, '.cimosa', 'config.json'), `${JSON.stringify(CIMOSA_CONFIG_BY_LEVEL[config], null, 2)}\n`);
}

function runGit(workDirectory, args) {
  return execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: workDirectory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

function commitBase(workDirectory) {
  runGit(workDirectory, ['init', '-q']);
  runGit(workDirectory, ['config', 'user.name', EVAL_IDENTITY.name]);
  runGit(workDirectory, ['config', 'user.email', EVAL_IDENTITY.email]);
  runGit(workDirectory, ['add', '-A']);
  runGit(workDirectory, ['commit', '-q', '-m', 'base']);
  return runGit(workDirectory, ['rev-parse', 'HEAD']);
}

// Only _base and fixture are copied: hidden/, reference/ and cheat/ never enter the agent's workdir.
function createWorkspace({ task, config, campaignId, runId, workRoot = DEFAULT_WORK_ROOT, repoRoot = REPO_ROOT }) {
  assertWorkRootOutsideRepository(workRoot, repoRoot);
  const runDirectory = path.join(workRoot, campaignId, runId);
  const workDirectory = path.join(runDirectory, 'work');
  for (const name of ['home', 'tmp']) fs.mkdirSync(path.join(runDirectory, name), { recursive: true });
  fs.mkdirSync(workDirectory, { recursive: true });
  fs.cpSync(task.baseDirectory, workDirectory, { recursive: true });
  fs.cpSync(path.join(task.directory, 'fixture'), workDirectory, { recursive: true });
  writeStringConfig(workDirectory, config);
  return { runDirectory, workDirectory, baseCommit: commitBase(workDirectory) };
}

module.exports = { createWorkspace, DEFAULT_WORK_ROOT };
