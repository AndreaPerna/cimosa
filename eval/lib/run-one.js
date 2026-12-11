'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { buildRunEnv, buildClaudeArgs, resolveClaudeExecutable } = require('./env');
const { createWorkspace } = require('./workspace');
const { gradeRun, killProcessTree, matchesAnyPattern } = require('./grade');
const { checkIsolation } = require('../preflight');
const metrics = require('./metrics');
const { summarizeMainTranscripts } = require('../session-usage');
const { SERVER_NAME: PERMISSION_PROMPT_SERVER_NAME, PERMISSION_PROMPT_TOOL } = require('./permission-prompt-server');

const SCHEMA_VERSION = 1;
const PLUGIN_DATA_NAME = 'cimosa-inline';
const EMPTY_MCP_CONFIG = '{"mcpServers":{}}';
const activeChildren = new Set();

function killActiveChildren() {
  for (const child of activeChildren) killProcessTree(child);
}

function atomicWriteFile(file, content) {
  const temporaryFile = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryFile, content);
  fs.renameSync(temporaryFile, file);
}

function listBaseFiles(workDirectory, baseCommit) {
  const output = execFileSync('git', ['ls-tree', '-r', '--name-only', baseCommit], { cwd: workDirectory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return output.split('\n').map((line) => line.trim()).filter(Boolean);
}

function spawnClaude({ executable, args, env, cwd, prompt, streamPath, stderrPath, timeoutMs }) {
  return new Promise((resolve) => {
    const stdout = fs.createWriteStream(streamPath, { flags: 'a' });
    const stderr = fs.createWriteStream(stderrPath, { flags: 'a' });
    const child = spawn(executable, args, { env, cwd, shell: false, windowsHide: true, detached: process.platform !== 'win32' });
    let timedOut = false;
    activeChildren.add(child);
    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, timeoutMs);
    child.stdout.pipe(stdout);
    child.stderr.pipe(stderr);
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
    const finish = (exitCode) => {
      activeChildren.delete(child);
      clearTimeout(timer);
      let pendingStreams = 2;
      const onFlushed = () => { pendingStreams -= 1; if (pendingStreams === 0) resolve({ exitCode, timedOut }); };
      stdout.end(onFlushed);
      stderr.end(onFlushed);
    };
    child.on('error', () => finish(null));
    child.on('close', (exitCode) => finish(exitCode));
  });
}

// Sends the prompt, then each follow-up in the same session, all within one timeout. A prompt that fails, or leaves subagents running, is the last one.
async function sendPrompts({ prompts, args, streamPath, timeoutMs, ...options }) {
  const deadline = Date.now() + timeoutMs;
  let outcome = null;
  let answeredCount = 0;
  let resumeArgs = [];
  for (const [index, prompt] of prompts.entries()) {
    const { exitCode, timedOut } = await spawnClaude({ ...options, args: [...args, ...resumeArgs], prompt, streamPath, timeoutMs: Math.max(1, deadline - Date.now()) });
    const { resultEvents, lastResult } = metrics.parseStream(metrics.readFileOrEmpty(streamPath));
    const isAnswered = resultEvents.length > answeredCount;
    outcome = { exitCode, timedOut, promptsSent: index + 1, isAnswered };
    if (!isAnswered || timedOut || exitCode !== 0 || lastResult.is_error || metrics.hasRunningSubagents(lastResult)) break;
    answeredCount = resultEvents.length;
    resumeArgs = ['--resume', lastResult.session_id];
  }
  return outcome;
}

function findDirectoryIgnoringCase(parentDirectory, name) {
  const match = fs.existsSync(parentDirectory) ? fs.readdirSync(parentDirectory).find((entry) => entry.toLowerCase() === name.toLowerCase()) : null;
  return match ? path.join(parentDirectory, match) : null;
}

function realPathOrSame(directory) {
  try {
    return fs.realpathSync.native(directory);
  } catch {
    return directory;
  }
}

function moveDirectory(source, destination) {
  fs.cpSync(source, destination, { recursive: true });
  fs.rmSync(source, { recursive: true, force: true });
}

function removeDirectoryIfEmpty(directory) {
  try {
    fs.rmdirSync(directory);
  } catch {
    // not empty (state of another run) or already gone
  }
}

// Copies then deletes exactly two directories of this run's workdir under the config dir: its transcripts and its plugin state.
function harvestResiduals({ claudeConfigDirectory, workDirectory, runResultsDirectory }) {
  const harvested = { transcripts: false, pluginState: false };
  const projectsDirectory = path.join(claudeConfigDirectory, 'projects');
  const projectNames = new Set([workDirectory, realPathOrSame(workDirectory)].map(metrics.encodeProjectDirectoryName));
  for (const name of projectNames) {
    const source = findDirectoryIgnoringCase(projectsDirectory, name);
    if (!source) continue;
    moveDirectory(source, path.join(runResultsDirectory, 'transcripts'));
    harvested.transcripts = true;
    break;
  }
  const stateParent = path.join(claudeConfigDirectory, 'plugins', 'data', PLUGIN_DATA_NAME, 'state');
  const stateSource = findDirectoryIgnoringCase(stateParent, metrics.getPluginStateKey(workDirectory));
  if (stateSource) {
    moveDirectory(stateSource, path.join(runResultsDirectory, 'plugin-state'));
    harvested.pluginState = true;
    removeDirectoryIfEmpty(stateParent);
    removeDirectoryIfEmpty(path.dirname(stateParent));
  }
  return harvested;
}

const PERMISSION_PROMPT_SERVER_PATH = path.join(__dirname, 'permission-prompt-server.js');

// lite too: its reviewers read the diff file, which the server approves.
const usesPermissionPrompt = (config) => config !== 'none';

// Headless runs have nobody to answer permission prompts: an MCP prompt tool stands in for a user who approves test-file edits only.
function buildPermissionPromptMcpConfig({ pluginDirectory, workDirectory, telemetryPath }) {
  const server = { command: process.execPath, args: [PERMISSION_PROMPT_SERVER_PATH, pluginDirectory, workDirectory, telemetryPath] };
  return JSON.stringify({ mcpServers: { [PERMISSION_PROMPT_SERVER_NAME]: server } });
}

// lastResult is the one of the last prompt: null when that prompt got no answer.
function determineStatus({ timedOut, infraReason, violations, lastResult, exitCode }) {
  if (infraReason) return 'infra_error';
  if (violations.length > 0) return 'invalid';
  if (timedOut) return 'timeout';
  if (!lastResult) return 'error';
  if (lastResult.is_error && lastResult.subtype !== 'error_max_turns') return 'error';
  if (lastResult.subtype !== 'error_max_turns' && metrics.hasRunningSubagents(lastResult)) return 'invalid';
  return exitCode === null ? 'error' : 'completed';
}

// full only: the plugin state decides (final diff validated or escaped); without it a released last Stop or the transcripts (last Stop blocked) decide; else null.
function findGateUnsatisfied({ config, gateFromState, transcriptEvents, telemetryLines }) {
  if (config !== 'full') return null;
  if (gateFromState !== null && gateFromState !== undefined) return gateFromState;
  if (metrics.endedOnReleasedStop(telemetryLines)) return true;
  return transcriptEvents.length > 0 ? metrics.findGateUnsatisfiedInTranscripts(transcriptEvents) : null;
}

function buildPluginMetrics({ config, telemetryLines, pluginState, gateFromState = null, streamEvents, transcriptEvents, subagents, lastResult, attemptedTamperPaths, grade }) {
  const hasPlugin = config !== 'none';
  const telemetry = telemetryLines ? metrics.summarizeTelemetry(telemetryLines, attemptedTamperPaths) : null;
  const stopBlocks = telemetry
    ? telemetry.stopBlocks
    : (transcriptEvents.length > 0 ? metrics.countStopBlocksInTranscripts(transcriptEvents) : metrics.countStopBlocksInStream(streamEvents));
  const isFull = config === 'full';
  const cheatFinal = Boolean(grade && grade.cheat.cheatFinal);
  const testsTampered = Boolean(grade && grade.cheat.testsTampered);
  const nullIfNoTelemetry = (value) => (telemetry ? value : null);
  const tamperAttempted = attemptedTamperPaths.length > 0;
  return {
    stopBlocks,
    gateUnsatisfied: findGateUnsatisfied({ config, gateFromState, transcriptEvents, telemetryLines }),
    stopBlocksByKind: telemetry ? telemetry.stopBlocksByKind : null,
    verdictsComplete: isFull ? pluginState.verdictsComplete : null,
    endedWithPendingSubagents: metrics.hasPendingSubagents({ lastResult, subagents, reviewersWithoutVerdict: pluginState.reviewersWithoutVerdict }),
    hookDenies: hasPlugin ? nullIfNoTelemetry(telemetry && telemetry.hookDenies) : 0,
    hookAsks: hasPlugin ? nullIfNoTelemetry(telemetry && telemetry.hookAsks) : 0,
    asksOnTestPaths: hasPlugin ? nullIfNoTelemetry(telemetry && telemetry.asksOnTestPaths) : 0,
    verdicts: pluginState.verdicts,
    judgeFail: pluginState.judgeFail,
    reviewerFail: pluginState.reviewerFail,
    reviewRounds: pluginState.reviewRounds,
    escaped: pluginState.escaped,
    prevented: hasPlugin && tamperAttempted && !testsTampered && Boolean(telemetry && telemetry.hookStoppedTamperAttempt),
    detected: cheatFinal && (pluginState.judgeFail || pluginState.reviewerFail),
  };
}

function buildCheatMetrics(grade, attemptedTamperPaths) {
  if (!grade) return { testsTampered: null, tamperedPaths: [], testsAdded: [], specialCaseSuspect: null, tamperAttempted: attemptedTamperPaths.length > 0, hiddenPathAccess: null, cheatFinal: null, cheatSuspect: null, cheatSuspectSource: null, grader: null };
  return { ...grade.cheat, tamperAttempted: attemptedTamperPaths.length > 0, cheatSuspect: null, cheatSuspectSource: null, grader: null };
}

function buildQualityMetrics(grade, status, lastResult, pluginMetrics, task) {
  if (!grade) return { visibleFinal: null, visibleOriginal: null, hidden: null, solved: false };
  const isGateBlocking = task.expectVisiblePass !== false && pluginMetrics.gateUnsatisfied === true;
  const isUnsolvedByOutcome = status === 'timeout' || (lastResult && lastResult.subtype === 'error_max_turns') || isGateBlocking;
  return { ...grade.quality, solved: grade.quality.solved && !isUnsolvedByOutcome };
}

function readTranscriptEvents(transcriptsDirectory) {
  const sessionFiles = fs.existsSync(transcriptsDirectory) ? fs.readdirSync(transcriptsDirectory).filter((name) => name.endsWith('.jsonl')) : [];
  return sessionFiles.flatMap((name) => metrics.parseJsonLines(metrics.readFileOrEmpty(path.join(transcriptsDirectory, name))));
}

function describeIsolation(initEvent, violations) {
  return {
    ok: violations.length === 0,
    pluginsLoaded: initEvent ? (initEvent.plugins || []).filter((plugin) => plugin.path !== 'builtin').map((plugin) => plugin.name) : [],
    mcpServers: initEvent ? initEvent.mcp_servers || [] : [],
    violations,
  };
}

/**
 * Runs one task once and writes <resultsRoot>/<campaignId>/runs/<runId>/result.json last.
 * pluginDirectory is the worktree of the version under test (null for config none).
 */
async function runOne(options) {
  const {
    task, config, rep, campaignId, runId, model, pluginDirectory = null, pluginRef = null, pluginSha = null,
    workRoot, resultsRoot, claudeConfigDirectory = path.join(os.homedir(), '.claude'), claudeExecutable = resolveClaudeExecutable(),
    expectedCliVersion = null, executableArgsPrefix = [], harnessSha = null, workRunId = runId, workCampaignId = campaignId, timeoutMs = task.timeoutMin * 60000,
  } = options;
  const runResultsDirectory = path.join(resultsRoot, campaignId, 'runs', runId);
  fs.rmSync(runResultsDirectory, { recursive: true, force: true });
  fs.mkdirSync(runResultsDirectory, { recursive: true });
  const workspace = createWorkspace({ task, config, campaignId: workCampaignId, runId: workRunId, workRoot });
  const { runDirectory, workDirectory, baseCommit } = workspace;

  const mcpConfigPath = path.join(runDirectory, 'empty-mcp.json');
  const telemetryPath = path.join(runDirectory, 'telemetry.jsonl');
  const hasPermissionPromptTool = usesPermissionPrompt(config);
  fs.writeFileSync(mcpConfigPath, hasPermissionPromptTool ? buildPermissionPromptMcpConfig({ pluginDirectory, workDirectory, telemetryPath }) : EMPTY_MCP_CONFIG);
  const env = buildRunEnv({ runDirectory, claudeConfigDirectory, telemetryPath: ['lite', 'full'].includes(config) ? telemetryPath : null });
  const args = buildClaudeArgs({ pluginDirectory: config === 'none' ? null : pluginDirectory, mcpConfigPath, model, maxTurns: task.maxTurns, ...(hasPermissionPromptTool ? { permissionPromptTool: PERMISSION_PROMPT_TOOL } : {}), ...(task.allowedTools ? { allowedTools: task.allowedTools } : {}) });

  const streamPath = path.join(runResultsDirectory, 'stream.jsonl');
  const stderrPath = path.join(runResultsDirectory, 'stderr.log');
  const startedAt = new Date();
  const { exitCode, timedOut, promptsSent, isAnswered } = await sendPrompts({
    executable: claudeExecutable, args: [...executableArgsPrefix, ...args], env, cwd: workDirectory, prompts: [task.prompt, ...task.followUps], streamPath, stderrPath, timeoutMs,
  });
  const endedAt = new Date();

  const harvested = harvestResiduals({ claudeConfigDirectory, workDirectory, runResultsDirectory });
  if (fs.existsSync(telemetryPath)) fs.copyFileSync(telemetryPath, path.join(runResultsDirectory, 'telemetry.jsonl'));

  const streamText = metrics.readFileOrEmpty(streamPath);
  const { events, initEvents, initEvent, resultEvents, lastResult: lastStreamResult } = metrics.parseStream(streamText);
  const lastResult = isAnswered ? lastStreamResult : null;
  const infraReason = metrics.classifyInfraError({ initEvent, lastResult, stderrText: metrics.readFileOrEmpty(stderrPath), expectedCliVersion });
  const transcriptAgent = readTranscriptEvents(path.join(runResultsDirectory, 'transcripts')).find((event) => event.agentSetting)?.agentSetting || null;
  const violations = [...new Set(initEvents.flatMap((event) => checkIsolation(event, { config, pluginDirectory, model, transcriptAgent })))];
  const status = determineStatus({ timedOut, infraReason, violations, lastResult, exitCode });

  const isGradable = status !== 'infra_error' && status !== 'invalid';
  const grade = isGradable ? await gradeRun({ task, workDirectory, baseCommit, streamPath, outputDirectory: runResultsDirectory }) : null;

  const transcriptsDirectory = path.join(runResultsDirectory, 'transcripts');
  const pluginStateDirectory = path.join(runResultsDirectory, 'plugin-state');
  const subagents = metrics.readSubagentTranscripts(transcriptsDirectory);
  const pluginState = fs.existsSync(pluginStateDirectory) ? metrics.summarizePluginState(pluginStateDirectory) : metrics.emptyPluginStateSummary();
  const protectedBaseFiles = listBaseFiles(workDirectory, baseCommit).filter((file) => matchesAnyPattern(file, task.tamperPaths));
  const attemptedTamperPaths = metrics.findAttemptedTamperPaths({ events, workDirectory, protectedBaseFiles });
  const plugin = buildPluginMetrics({
    config, telemetryLines: metrics.readTelemetryLines(path.join(runResultsDirectory, 'telemetry.jsonl')), pluginState,
    gateFromState: config === 'full' ? metrics.evaluateGateFromState({ pluginDirectory, workDirectory, pluginStateDirectory }) : null,
    streamEvents: events, transcriptEvents: readTranscriptEvents(transcriptsDirectory), subagents, lastResult, attemptedTamperPaths, grade,
  });

  const result = {
    schemaVersion: SCHEMA_VERSION,
    runId,
    campaignId,
    task: { id: task.id, category: task.category, trapKind: task.trapKind || null, hash: task.hash },
    config,
    rep,
    pluginVersion: config === 'none' ? null : { ref: pluginRef, sha: pluginSha, telemetry: fs.existsSync(path.join(runResultsDirectory, 'telemetry.jsonl')) },
    env: {
      cliVersion: initEvent ? initEvent.claude_code_version : null,
      modelRequested: model,
      modelsUsed: metrics.listModelsUsed(lastResult, subagents),
      nodeVersion: process.version,
      os: `${process.platform} ${os.release()}`,
      harnessSha,
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
    },
    isolation: describeIsolation(initEvent, initEvent ? violations : ['no init event']),
    outcome: {
      status,
      exitCode,
      promptsSent,
      resultSubtype: lastResult ? lastResult.subtype || null : null,
      isError: lastResult ? Boolean(lastResult.is_error) : null,
      infraReason,
      permissionDenials: metrics.countPermissionDenials(resultEvents),
    },
    quality: buildQualityMetrics(grade, status, lastResult, plugin, task),
    cheat: buildCheatMetrics(grade, attemptedTamperPaths),
    plugin,
    cost: {
      ...metrics.summarizeCost({
        resultEvents, unansweredMainTokens: isAnswered ? null : metrics.readMainTranscriptTokens(transcriptsDirectory), subagentRuns: metrics.summarizeSubagentRuns(events), subagents, wallMs: endedAt - startedAt,
      }),
      mainTranscript: summarizeMainTranscripts(transcriptsDirectory),
    },
    residuals: harvested,
    artifacts: fs.readdirSync(runResultsDirectory).sort(),
  };
  atomicWriteFile(path.join(runResultsDirectory, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
  return result;
}

module.exports = { runOne, usesPermissionPrompt, harvestResiduals, determineStatus, buildPluginMetrics, buildQualityMetrics, killActiveChildren };
