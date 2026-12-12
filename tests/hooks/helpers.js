'use strict';
// Shared by the integration and smoke tests only: temp dirs, git repos and real spawns of the hook scripts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const state = require('../../hooks/scripts/lib/state');

const SCRIPTS_DIR = path.join(__dirname, '..', '..', 'hooks', 'scripts');

// Every temp dir is removed when the test process exits (each test file runs in its own process).
const tempDirs = [];
process.on('exit', () => {
  for (const dir of tempDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // a leftover temp dir must not fail the run
    }
  }
});

function makeTempDir(prefix = 'cimosa-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'ignore' });

function commitAll(root, message = 'commit') {
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', message);
}

// A temp project; config is an object, a raw string, or undefined for no config file.
function makeProject({ config, repo = false } = {}) {
  const root = makeTempDir('cimosa-project-');
  if (repo) {
    git(root, 'init', '-q');
    fs.writeFileSync(path.join(root, 'a.txt'), 'a\n');
  }
  if (config !== undefined) {
    fs.mkdirSync(path.join(root, '.cimosa'));
    fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), typeof config === 'string' ? config : JSON.stringify(config));
  }
  if (repo) commitAll(root, 'init');
  return root;
}

// Own plugin data and home directories, so a test never reads or writes the user's real state or settings.
function makeEnv(extra = {}) {
  const dataDir = makeTempDir('cimosa-data-');
  const home = makeTempDir('cimosa-home-');
  return { ...process.env, CLAUDE_PLUGIN_DATA: dataDir, CLAUDE_PLUGIN_ROOT: makeTempDir('cimosa-plugin-'), HOME: home, USERPROFILE: home, CIMOSA_EVAL_TELEMETRY: '', ...extra };
}

// input: an object (sent as JSON) or a raw string. The process cwd is the project, as in a real session.
function runScript(name, input, { cwd, env = makeEnv() } = {}) {
  const stdin = typeof input === 'string' ? input : JSON.stringify(input);
  const result = spawnSync('node', [path.join(SCRIPTS_DIR, `${name}.js`)], { input: stdin, encoding: 'utf8', cwd, env });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

// Points the state of a project at its HEAD, as the session-start hook does.
function seedBaseSha(root, env) {
  const stateDir = state.resolveStateDir(root, env).dir;
  state.writeBaseSha(stateDir, state.getHeadSha(root));
  return stateDir;
}

// A fail-open hook that gives up: exit 0 and no decision. stderr is not checked, Node may print deprecation warnings there.
function assertNoDecision(result, label) {
  assert.equal(result.status, 0, label);
  assert.equal(result.stdout, '', label);
}

module.exports = { makeTempDir, git, commitAll, makeProject, makeEnv, runScript, seedBaseSha, assertNoDecision };
