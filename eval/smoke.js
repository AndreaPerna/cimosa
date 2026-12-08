'use strict';
// Real Claude Code session against the working tree: the stop checks must run only for turns that change code.
// Uses your Claude login and a few small-model turns. Windows only, like the rest of the harness.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { buildRunEnv, buildClaudeArgs, resolveClaudeExecutable } = require('./lib/env');
const { parseStream } = require('./preflight');
const state = require('../hooks/scripts/lib/state');

const pluginDirectory = path.join(__dirname, '..');
const runDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-smoke-'));
const inRun = (...segments) => path.join(runDirectory, ...segments);
const project = inRun('work');
const telemetryPath = inRun('telemetry.jsonl');
const testLog = inRun('test-runs.log');
const env = buildRunEnv({ runDirectory, telemetryPath });
const git = (...args) => execFileSync('git', args, { cwd: project, stdio: 'ignore' });
const readOrEmpty = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');

// The test command always fails, so a checked turn ends with a release and never starts the reviewers.
function prepareProject() {
  for (const name of ['home', 'tmp', 'work']) fs.mkdirSync(inRun(name));
  fs.writeFileSync(inRun('mcp.json'), '{"mcpServers":{}}');
  fs.writeFileSync(inRun('failing-test.js'), `require('node:fs').appendFileSync(${JSON.stringify(testLog)}, 'x'); console.log('expected failure'); process.exit(1);`);
  fs.mkdirSync(path.join(project, '.cimosa'));
  fs.writeFileSync(path.join(project, '.cimosa', 'config.json'), JSON.stringify({ level: 'full', commands: { test: `node "${inRun('failing-test.js')}"` }, testPaths: [] }));
  fs.writeFileSync(path.join(project, 'a.js'), 'const a = 1;\n');
  git('init', '-q');
  git('add', '-A');
  git('-c', 'user.name=smoke', '-c', 'user.email=smoke@example.invalid', 'commit', '-q', '-m', 'init');
  fs.appendFileSync(path.join(project, 'a.js'), 'const pending = 2;\n');
}

// Runs one prompt in a new session and returns what the Stop hook did.
function runTurn(executable, prompt) {
  for (const file of [telemetryPath, testLog]) fs.rmSync(file, { force: true });
  const args = buildClaudeArgs({ pluginDirectory, mcpConfigPath: inRun('mcp.json'), model: 'haiku', maxTurns: 8 });
  const { stdout, stderr } = spawnSync(executable, args, { cwd: project, env, input: prompt, encoding: 'utf8', timeout: 240000, windowsHide: true });
  const { initEvent, resultEvent } = parseStream(stdout || '');
  assert.ok(initEvent?.plugins?.some((plugin) => plugin.name === 'cimosa'), `cimosa was not loaded: ${stderr}`);
  assert.ok(resultEvent, `the session did not finish: ${stderr}`);
  const stops = readOrEmpty(telemetryPath).split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((line) => line.script === 'stop.js');
  return { testRuns: readOrEmpty(testLog).length, decisions: stops.map((line) => line.decision) };
}

function main() {
  const executable = resolveClaudeExecutable();
  assert.ok(executable, 'claude.exe not found on PATH');
  prepareProject();

  const question = runTurn(executable, 'Without using any tool, reply with one word: what is the capital of Italy?');
  console.log('question:', JSON.stringify(question));
  assert.deepEqual(question, { testRuns: 0, decisions: ['warn'] });

  const document = runTurn(executable, 'Create the file NOTES.md containing the single word hello. Change nothing else.');
  console.log('document:', JSON.stringify(document));
  assert.ok(fs.existsSync(path.join(project, 'NOTES.md')), 'NOTES.md was not written');
  assert.deepEqual(document, { testRuns: 0, decisions: ['warn'] });

  const code = runTurn(executable, 'Create the file b.js containing exactly: const b = 1; Change nothing else. If a check fails, do not fix anything: just say so and stop.');
  console.log('code:', JSON.stringify(code));
  assert.ok(fs.existsSync(path.join(project, 'b.js')), 'b.js was not written');
  assert.ok(code.testRuns >= 1, 'the checks did not run after a code change');
  assert.equal(code.decisions[0], 'block');
  console.log('smoke test passed');
}

function cleanUp() {
  const dataDir = path.join(env.CLAUDE_CONFIG_DIR, 'plugins', 'data', 'cimosa-inline');
  fs.rmSync(state.resolveStateDir(project, { CLAUDE_PLUGIN_DATA: dataDir }).dir, { recursive: true, force: true });
  fs.rmSync(runDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

try {
  main();
} finally {
  cleanUp();
}
