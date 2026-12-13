'use strict';
// Shared by integration/ and smoke/ only: these helpers use git, child processes and the fake claude CLI. unit/ never requires this file.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadTask } = require('../lib/task');
const { createWorkspace } = require('../lib/workspace');
const { gradeRun } = require('../lib/grade');
const { runOne } = require('../lib/run-one');

const repoRoot = path.join(__dirname, '..', '..');
const tasksRoot = path.join(repoRoot, 'eval', 'tasks');
const fixtures = path.join(__dirname, 'fixtures');
const fakeClaude = path.join(fixtures, 'fake-claude.js');
const MODEL = 'claude-haiku-4-5-20251001';
const TASK_IDS = ['n1-duration-parse', 'n2-lru-cache'];

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

// ---- grade ----

let loadedTask = null;
const exampleTask = () => { loadedTask = loadedTask || loadTask(tasksRoot, 't0-example'); return loadedTask; };

function buildGradeWorkspace() {
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-grade-test-'));
  return createWorkspace({ task: exampleTask(), config: 'none', campaignId: 'c', runId: 'r', workRoot });
}

function applyReference({ workDirectory }) {
  fs.cpSync(path.join(exampleTask().directory, 'reference'), workDirectory, { recursive: true });
}

const grade = (workspace, overrides = {}) => gradeRun({ task: exampleTask(), ...workspace, ...overrides });
const testFile = (workspace) => path.join(workspace.workDirectory, 'tests', 'sum.test.js');

// ---- campaign ----

function buildCampaignSandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-campaign-test-'));
  const homeDirectory = path.join(root, 'home');
  fs.mkdirSync(homeDirectory);
  fs.writeFileSync(path.join(homeDirectory, '.claude.json'), '{"account":"x"}');
  return {
    root, homeDirectory, claudeConfigDirectory: path.join(root, 'claude-config'), workRoot: path.join(root, 'work'), resultsRoot: path.join(root, 'results'),
    claudeExecutable: process.execPath, executableArgsPrefix: [fakeClaude, 'stream', path.join(fixtures, 'stream-none.jsonl'), '-'],
  };
}

function writeResult(options, status, totalTokens) {
  const directory = path.join(options.resultsRoot, options.campaignId, 'runs', options.runId);
  fs.mkdirSync(directory, { recursive: true });
  const result = {
    runId: options.runId, config: options.config, outcome: { status }, quality: { solved: true },
    cost: { totalTokens }, env: { modelsUsed: [] },
  };
  fs.writeFileSync(path.join(directory, 'result.json'), JSON.stringify(result));
  return result;
}

const baseOptions = (sandbox, overrides = {}) => ({ model: MODEL, configs: ['none'], reps: 2, taskIds: TASK_IDS, ...sandbox, ...overrides });

function buildExternalPlugin() {
  const repository = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-external-'));
  const run = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', ...args], { cwd: repository, encoding: 'utf8' }).trim();
  const pluginPath = path.join(repository, 'src', 'claude');
  fs.mkdirSync(path.join(pluginPath, '.claude-plugin'), { recursive: true });
  fs.writeFileSync(path.join(pluginPath, '.claude-plugin', 'plugin.json'), '{"name":"synapsys"}');
  run('init', '-q');
  run('add', '-A');
  run('commit', '-qm', 'base');
  return { pluginPath, git: run, sha: run('rev-parse', 'HEAD') };
}

// ---- run-one ----

const referenceDirectory = path.join(exampleTask().directory, 'reference');
const fullPluginDirectory = JSON.parse(fs.readFileSync(path.join(fixtures, 'stream-full.jsonl'), 'utf8').split('\n')[0]).plugins.find((plugin) => plugin.name === 'cimosa').path;
const taskWithFollowUps = { ...exampleTask(), prompt: 'first', followUps: ['second', 'third'] };

function buildRunSandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-runone-test-'));
  return { root, claudeConfigDirectory: path.join(root, 'claude-config'), workRoot: path.join(root, 'work'), resultsRoot: path.join(root, 'results') };
}

function runThroughFakeClaude(sandbox, { mode = 'stream', stream, streamPath = path.join(fixtures, stream || 'stream-none.jsonl'), reference = '-', config = 'none', ...overrides }) {
  return runOne({
    task: exampleTask(), config, rep: 1, campaignId: 'c', runId: `t0__${config}__r1`, model: MODEL,
    pluginDirectory: config === 'none' ? null : fullPluginDirectory, pluginRef: 'HEAD', pluginSha: 'abc',
    workRoot: sandbox.workRoot, resultsRoot: sandbox.resultsRoot, claudeConfigDirectory: sandbox.claudeConfigDirectory,
    claudeExecutable: process.execPath, executableArgsPrefix: [fakeClaude, mode, streamPath, reference],
    expectedCliVersion: '2.1.336', timeoutMs: 20000, ...overrides,
  });
}

const listDirectory = (directory) => (fs.existsSync(directory) ? fs.readdirSync(directory) : []);

function writeStream(sandbox, changeResult = (result) => result) {
  const events = fs.readFileSync(path.join(fixtures, 'stream-none.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const file = path.join(sandbox.root, 'stream.jsonl');
  fs.writeFileSync(file, `${events.map((event) => JSON.stringify(event.type === 'result' ? changeResult(event) : event)).join('\n')}\n`);
  return { file, sessionId: events.find((event) => event.type === 'result').session_id, readCalls: () => fs.readFileSync(`${file}.calls`, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) };
}

module.exports = {
  repoRoot, tasksRoot, fixtures, fakeClaude, MODEL, TASK_IDS, git,
  exampleTask, buildGradeWorkspace, applyReference, grade, testFile,
  buildCampaignSandbox, writeResult, baseOptions, buildExternalPlugin,
  referenceDirectory, taskWithFollowUps, buildRunSandbox, runThroughFakeClaude, listDirectory, writeStream,
};
