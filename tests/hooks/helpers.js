'use strict';
// Shared by the integration and smoke tests only: temp dirs, git repos and real spawns of the hook scripts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const state = require('../../hooks/scripts/lib/state');
const stop = require('../../hooks/scripts/stop');
const turnStart = require('../../hooks/scripts/turn-start');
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

// input: an object (sent as JSON) or a raw string. The process cwd is the project, as in a real session. Node deprecation warnings are off, so stderr is the hook's own.
function runScript(name, input, { cwd, env = makeEnv() } = {}) {
  const stdin = typeof input === 'string' ? input : JSON.stringify(input);
  const result = spawnSync('node', [path.join(SCRIPTS_DIR, `${name}.js`)], { input: stdin, encoding: 'utf8', cwd, env: { ...env, NODE_OPTIONS: '--no-deprecation' } });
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

// A check tool for the real runner: it appends its name to the log, prints NAME-OUTPUT-MARKER, then by mode succeeds, fails ('fail') or appends to the file `extra` ('touch').
let toolScript;
function toolCommand(logFile, name, mode = 'ok', extra = '') {
  if (!toolScript) {
    toolScript = path.join(makeTempDir(), 'tool.js');
    fs.writeFileSync(toolScript, [
      "const fs = require('node:fs');",
      'const [, , logFile, name, mode, extra] = process.argv;',
      "fs.appendFileSync(logFile, name + '\\n');",
      "console.log(name.toUpperCase() + '-OUTPUT-MARKER');",
      "if (mode === 'fail') process.exit(1);",
      "if (mode === 'touch') fs.appendFileSync(extra, 'changed by check\\n');",
    ].join('\n'));
  }
  return `node "${toolScript}" "${logFile}" ${name} ${mode} ${extra ? `"${extra}"` : ''}`.trim();
}

// A project for the in-process stop hook. Its checks are shell builtins that append their name to a log, so a run is cheap and visible.
// commandsOf(log, tool): tool(name, mode, extra) is a real command with output (see toolCommand).
function makeStopProject(commandsOf = defaultCommands, { repo = true } = {}) {
  const logFile = path.join(makeTempDir(), 'runs.log');
  const log = (name) => `echo ${name}>> "${logFile}"`;
  const tool = (name, mode, extra) => toolCommand(logFile, name, mode, extra);
  const root = makeProject({ repo, config: { level: 'full', commands: commandsOf(log, tool) } });
  const env = { CLAUDE_PLUGIN_DATA: makeTempDir() };
  const stateDir = repo ? seedBaseSha(root, env) : state.resolveStateDir(root, env).dir;
  return describeStopProject({ root, env, stateDir, logFile, log });
}

// An independent copy of a stop project, with its files, its repository and its state as they are now (for the tests that start from one validated project).
// Its checks still log to the file of the original: use a stub runner and not runs().
function cloneStopProject(template) {
  const root = makeTempDir('cimosa-project-');
  fs.cpSync(template.root, root, { recursive: true });
  const env = { CLAUDE_PLUGIN_DATA: makeTempDir() };
  const stateDir = state.resolveStateDir(root, env).dir;
  fs.cpSync(template.stateDir, stateDir, { recursive: true });
  return describeStopProject({ root, env, stateDir, logFile: template.logFile, log: template.log });
}

function describeStopProject({ root, env, stateDir, logFile, log }) {
  const project = {
    logFile,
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
// execute: a stub runner (see stubExecute) instead of spawning the configured commands.
async function runStop(project, { env = project.env, input = {}, execute } = {}) {
  const chunks = [];
  const write = process.stderr.write;
  process.stderr.write = (chunk) => { chunks.push(String(chunk)); return true; };
  try {
    const output = await stop.run({ cwd: project.root, last_assistant_message: 'done', ...input }, { cwd: project.root, env, execute });
    return { output, stderr: chunks.join('') };
  } finally {
    process.stderr.write = write;
  }
}
const assertValidated = (result, label) => assert.deepEqual([result.output, result.stderr], [null, ''], label);

// For the tests of a file that share one repository (a stop project): scope() resets its files to the first commit and gives a state of its own,
// seeded at that commit, with prompt and stop in process and a stub runner for the checks. Another project can be passed to scope() to include it.
function makeScoper(shared) {
  const firstCommits = new Map([[shared.root, state.getHeadSha(shared.root)]]);
  const resetFiles = (project = shared) => {
    if (!firstCommits.has(project.root)) firstCommits.set(project.root, state.getHeadSha(project.root));
    git(project.root, 'reset', '--hard', '-q', firstCommits.get(project.root));
    git(project.root, 'clean', '-fdq');
  };
  function scope(project = shared, { env = { CLAUDE_PLUGIN_DATA: makeTempDir() }, runner = stubExecute() } = {}) {
    resetFiles(project);
    const stateDir = seedBaseSha(project.root, env);
    return {
      root: project.root, env, stateDir, runner,
      write: (file, content = 'changed\n') => project.write(file, content),
      // As the old spawn helpers did on every call: a prompt prints nothing, a stop writes nothing to stderr.
      prompt: (input = {}) => {
        const output = turnStart.run({ cwd: project.root, session_id: 's1', ...input }, { cwd: project.root, env });
        assert.equal(output, null, 'a prompt prints nothing');
        return output;
      },
      stop: async (input = {}) => {
        const result = await runStop(project, { env, execute: runner.execute, input: { session_id: 's1', ...input } });
        assert.equal(result.stderr, '', 'the stop writes nothing to stderr');
        return result.output;
      },
      codeHash: () => state.getCodeSnapshot(project.root, stateDir, []).hash,
      turnHash: () => state.readTurn(stateDir, 's1').hash,
      passReview: () => {
        const { hash } = state.getReviewSnapshot(project.root, stateDir, []);
        for (const agentType of REVIEW_AGENT_TYPES) state.writeVerdict(stateDir, hash, agentType, { verdict: 'PASS' });
      },
    };
  }
  return { scope, resetFiles };
}

// A fail-open hook that gives up: exit 0, no decision and nothing on stderr.
function assertNoDecision(result, label) {
  assert.equal(result.status, 0, label);
  assert.equal(result.stdout, '', label);
  assert.equal(result.stderr, '', label);
}

// Inputs a hook that has nothing to do with must ignore: unreadable, valid JSON without its fields, and a payload of another tool.
const SILENT_INPUTS = ['', 'not json', 'null', '42', '{}', '{"cwd":"C:\\\\x","tool_name":"Bash","tool_input":{"command":"rm -rf /"}}'];

module.exports = { SILENT_INPUTS, makeTempDir, git, commitAll, makeProject, makeEnv, runScript, seedBaseSha, assertNoDecision, makeStopProject, cloneStopProject, stubExecute, runStop, makeScoper, assertValidated, NO_VERDICT };
