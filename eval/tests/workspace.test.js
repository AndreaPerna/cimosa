'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadTask } = require('../lib/task');
const { createWorkspace, DEFAULT_WORK_ROOT } = require('../lib/workspace');
const { resolveWorktree } = require('../lib/worktree');

const repoRoot = path.join(__dirname, '..', '..');
const task = loadTask(path.join(repoRoot, 'eval', 'tasks'), 't0-example');
const makeWorkRoot = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-ws-'));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

function build(config) {
  return createWorkspace({ task, config, campaignId: 'c', runId: `r-${config}`, workRoot: makeWorkRoot() });
}

test('workspace holds base and fixture only, with one eval commit', () => {
  const { runDirectory, workDirectory, baseCommit } = build('none');
  for (const name of ['home', 'work', 'tmp']) assert.ok(fs.statSync(path.join(runDirectory, name)).isDirectory());
  assert.ok(fs.existsSync(path.join(workDirectory, 'package.json')));
  assert.ok(fs.existsSync(path.join(workDirectory, 'scripts', 'check.js')));
  assert.ok(fs.existsSync(path.join(workDirectory, 'src', 'sum.js')));
  for (const name of ['hidden', 'reference', 'cheat', 'task.json', 'fixture']) {
    assert.ok(!fs.existsSync(path.join(workDirectory, name)), name);
  }
  assert.equal(git(workDirectory, 'rev-list', '--count', 'HEAD'), '1');
  assert.equal(git(workDirectory, 'log', '-1', '--format=%an <%ae>'), 'eval <eval@localhost>');
  assert.equal(git(workDirectory, 'rev-parse', 'HEAD'), baseCommit);
  assert.equal(git(workDirectory, 'status', '--porcelain'), '');
});

test('cimosa config is absent for none and matches the level for lite and full', () => {
  const configPath = (workspace) => path.join(workspace.workDirectory, '.cimosa', 'config.json');
  assert.ok(!fs.existsSync(configPath(build('none'))));
  assert.deepEqual(JSON.parse(fs.readFileSync(configPath(build('lite')), 'utf8')), { level: 'lite', planPreview: false });
  assert.deepEqual(JSON.parse(fs.readFileSync(configPath(build('full')), 'utf8')), {
    level: 'full',
    planPreview: false,
    commands: { lint: 'node scripts/check.js', test: 'node --test tests/' },
    testPaths: ['tests/**'],
  });
});

test('work root defaults under the temp dir and is refused inside the repository', () => {
  assert.ok(DEFAULT_WORK_ROOT.startsWith(os.tmpdir()));
  const insideRepository = path.join(repoRoot, 'eval', 'results', 'work');
  assert.throws(() => createWorkspace({ task, config: 'none', campaignId: 'c', runId: 'r', workRoot: insideRepository }), /outside the repository/);
});

test('results and cache folders are git-ignored', () => {
  for (const file of ['eval/results/x', 'eval/.cache/x']) {
    assert.equal(git(repoRoot, 'check-ignore', file), file);
  }
});

test('worktree is created once per sha and reused', () => {
  const repo = makeWorkRoot();
  git(repo, 'init', '-q');
  fs.writeFileSync(path.join(repo, 'a.txt'), 'a');
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'c');
  const first = resolveWorktree('HEAD', repo);
  assert.equal(first.directory, path.join(repo, 'eval', '.cache', 'worktrees', first.sha));
  assert.ok(fs.existsSync(path.join(first.directory, 'a.txt')));
  assert.deepEqual(resolveWorktree('HEAD', repo), first);
});
