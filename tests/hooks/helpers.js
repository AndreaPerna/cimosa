'use strict';
// Shared by the integration and smoke tests only: temp dirs, git repos and real spawns of the hook scripts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const state = require('../../hooks/scripts/lib/state');
const stop = require('../../hooks/scripts/stop');
const { REVIEW_AGENT_TYPES } = require('../../hooks/scripts/lib/review-agents');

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

const NO_VERDICT = /^No verdict for the current diff/;
const defaultCommands = (log) => ({ lint: log('lint'), test: log('test') });

// A project for the in-process stop hook. Its checks are shell builtins that append their name to a log, so a run is cheap and visible.
function makeStopProject(commandsOf = defaultCommands, { repo = true } = {}) {
  const logFile = path.join(makeTempDir(), 'runs.log');
  const log = (name) => `echo ${name}>> "${logFile}"`;
  const root = makeProject({ repo, config: { level: 'full', commands: commandsOf(log) } });
  const env = { CLAUDE_PLUGIN_DATA: makeTempDir() };
  const stateDir = repo ? seedBaseSha(root, env) : state.resolveStateDir(root, env).dir;
  const project = {
    root, env, stateDir, log,
    runs: () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : []),
    edit: (text = 'edit\n', file = 'a.txt') => fs.appendFileSync(path.join(root, file), text),
    write: (file, content = 'text\n') => {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), content);
    },
    touchConfig: () => fs.appendFileSync(path.join(root, '.cimosa', 'config.json'), ' '),
    diffHash: () => state.takeDiffSnapshot(root, stateDir).snapshot.hash,
    reviewSnapshot: () => state.getReviewSnapshot(root, stateDir, []),
    // What the stop hook holds for the current files: the diff snapshot plus the review snapshot.
    tracking: () => ({ root, stateDir, ...state.takeDiffSnapshot(root, stateDir), review: state.getReviewSnapshot(root, stateDir, []) }),
    // Writes the verdicts of the three reviewers for a review hash (by default that of the current files).
    seed: (verdict = 'PASS', hash = project.reviewSnapshot().hash) => REVIEW_AGENT_TYPES.forEach((agentType) => state.writeVerdict(stateDir, hash, agentType, { verdict })),
  };
  return project;
}

// A runner that reports results without spawning, and counts its calls.
function stubExecute(status = 0) {
  const calls = [];
  const execute = async (command) => {
    calls.push(command);
    return { status, output: 'stub output', timedOut: false };
  };
  return { calls, execute };
}

// stderr is captured: the hook writes its warnings there. Replacing process.stderr.write is safe because node:test runs the tests of a file one after the other.
async function runStop(project, { env = project.env, input = {} } = {}) {
  const chunks = [];
  const write = process.stderr.write;
  process.stderr.write = (chunk) => { chunks.push(String(chunk)); return true; };
  try {
    const output = await stop.run({ cwd: project.root, last_assistant_message: 'done', ...input }, { cwd: project.root, env });
    return { output, stderr: chunks.join('') };
  } finally {
    process.stderr.write = write;
  }
}
const assertValidated = (result, label) => assert.deepEqual([result.output, result.stderr], [null, ''], label);

// A fail-open hook that gives up: exit 0 and no decision. stderr is not checked, Node may print deprecation warnings there.
function assertNoDecision(result, label) {
  assert.equal(result.status, 0, label);
  assert.equal(result.stdout, '', label);
}

module.exports = { makeTempDir, git, commitAll, makeProject, makeEnv, runScript, seedBaseSha, assertNoDecision, makeStopProject, stubExecute, runStop, assertValidated, NO_VERDICT };
