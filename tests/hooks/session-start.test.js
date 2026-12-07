'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const state = require('../../hooks/scripts/lib/state');

const scriptPath = path.join(__dirname, '..', '..', 'hooks', 'scripts', 'session-start.js');
const makeTempDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-start-'));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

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

function writeSettings(directory, relativePath, settings) {
  const file = path.join(directory, relativePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings));
}

// Runs the hook with an isolated home and plugin data directory.
function runSessionStart(cwd, { home = makeTempDirectory(), dataDir = makeTempDirectory(), withData = true } = {}) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.CLAUDE_PLUGIN_DATA;
  if (withData) env.CLAUDE_PLUGIN_DATA = dataDir;
  const result = spawnSync('node', [scriptPath], { input: JSON.stringify({ cwd }), encoding: 'utf8', env });
  assert.equal(result.status, 0);
  const output = result.stdout ? JSON.parse(result.stdout) : null;
  return { output, context: output?.hookSpecificOutput.additionalContext, dataDir, home, stderr: result.stderr };
}

test('emits SessionStart context with the level, under 2000 characters', () => {
  const root = makeRepository({ withCommit: true });
  const { output, context } = runSessionStart(root);
  assert.equal(output.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(context, /level: lite/);
  assert.ok(context.length < 2000);
});

test('reports the configured level and keeps the context bounded with many warnings', () => {
  const root = makeRepository({ withCommit: true });
  fs.mkdirSync(path.join(root, '.cimosa'));
  fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), JSON.stringify({ level: 'full', commands: {}, testPaths: 'x' }));
  const { context } = runSessionStart(root);
  assert.match(context, /level: full/);
  assert.match(context, /commands\.test is missing/);
  assert.ok(context.length < 2000);
});

test('invalid level falls back to lite with a warning', () => {
  const root = makeRepository({ withCommit: true });
  fs.mkdirSync(path.join(root, '.cimosa'));
  fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), JSON.stringify({ level: 'strict' }));
  const { context } = runSessionStart(root);
  assert.match(context, /level: lite/);
  assert.match(context, /"strict" is invalid/);
});

test('warns when ponytail is not enabled', () => {
  const { context } = runSessionStart(makeRepository({ withCommit: true }));
  assert.match(context, /ponytail plugin not enabled/);
});

for (const [label, relativeBase, scope] of [
  ['user settings', null, 'home'],
  ['project settings', '.claude/settings.json', 'project'],
  ['project local settings', '.claude/settings.local.json', 'project'],
]) {
  test(`no ponytail warning when enabled in ${label}`, () => {
    const root = makeRepository({ withCommit: true });
    const home = makeTempDirectory();
    const settings = { enabledPlugins: { 'ponytail@ponytail': true } };
    if (scope === 'home') writeSettings(home, '.claude/settings.json', settings);
    else writeSettings(root, relativeBase, settings);
    const { context } = runSessionStart(root, { home });
    assert.doesNotMatch(context, /ponytail plugin not enabled/);
  });
}

test('ponytail disabled explicitly still warns', () => {
  const root = makeRepository({ withCommit: true });
  writeSettings(root, '.claude/settings.json', { enabledPlugins: { 'ponytail@ponytail': false } });
  assert.match(runSessionStart(root).context, /ponytail plugin not enabled/);
});

test('first start sets baseSha to HEAD and a later start keeps it', () => {
  const root = makeRepository({ withCommit: true });
  const first = runSessionStart(root);
  const stateDir = state.resolveStateDir(state.getProjectRoot(root), { CLAUDE_PLUGIN_DATA: first.dataDir }).dir;
  const initialHead = git(root, 'rev-parse', 'HEAD');
  assert.equal(state.readBaseSha(stateDir), initialHead);

  fs.writeFileSync(path.join(root, 'b.txt'), 'b');
  git(root, 'add', 'b.txt');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'second');
  runSessionStart(root, { dataDir: first.dataDir });
  assert.equal(state.readBaseSha(stateDir), initialHead);
});

test('first start in a repository without commits sets baseSha to the empty tree', () => {
  const root = makeRepository({ withCommit: false });
  const { dataDir } = runSessionStart(root);
  const stateDir = state.resolveStateDir(state.getProjectRoot(root), { CLAUDE_PLUGIN_DATA: dataDir }).dir;
  assert.equal(state.readBaseSha(stateDir), state.EMPTY_TREE_SHA);
});

test('full level warns about missing plugin data and non-git projects, lite stays quiet', () => {
  const fullRoot = makeRepository({ withCommit: true });
  fs.mkdirSync(path.join(fullRoot, '.cimosa'));
  fs.writeFileSync(path.join(fullRoot, '.cimosa', 'config.json'), JSON.stringify({ level: 'full' }));
  assert.match(runSessionStart(fullRoot, { withData: false }).context, /CLAUDE_PLUGIN_DATA is not set/);

  const plainDirectory = makeTempDirectory();
  fs.mkdirSync(path.join(plainDirectory, '.cimosa'));
  fs.writeFileSync(path.join(plainDirectory, '.cimosa', 'config.json'), JSON.stringify({ level: 'full' }));
  assert.match(runSessionStart(plainDirectory).context, /not a git repository/);

  assert.doesNotMatch(runSessionStart(makeTempDirectory(), { withData: false }).context, /CLAUDE_PLUGIN_DATA|git repository/);
});

test('never throws on garbage input', () => {
  const result = spawnSync('node', [scriptPath], { input: 'not json', encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
});
