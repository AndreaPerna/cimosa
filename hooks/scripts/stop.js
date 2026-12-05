'use strict';
const path = require('node:path');
const { runHookAsync, buildStopBlock } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const { runCommand, tailLines } = require('./lib/command-runner');
const state = require('./lib/state');

const DEFAULT_DEADLINE_MS = 540000;
const CHECK_NAMES = ['lint', 'typecheck', 'architecture', 'test'];
const OUTPUT_TAIL_LINES = 30;

function getDeadlineMs(env = process.env) {
  const configured = Number.parseInt(env.STRING_STOP_DEADLINE_MS, 10);
  return configured > 0 ? configured : DEFAULT_DEADLINE_MS;
}

// Diff taken against baseSha; an unreachable baseSha falls back to HEAD and is never treated as empty.
function takeSnapshot(root, stateDir) {
  const baseSha = state.readBaseSha(stateDir);
  const snapshot = state.getDiffSnapshot(root, baseSha);
  if (!snapshot.warning) return { snapshot, isBaseUnreachable: false, isBaseMissing: !baseSha, warning: null };
  return { snapshot: { ...state.getDiffSnapshot(root, null), isEmpty: false }, isBaseUnreachable: true, isBaseMissing: false, warning: snapshot.warning };
}

function openDiffTracking(gitState, warnings) {
  if (!gitState.isRepository) {
    warnings.push('not a git repository: the stop checks always run');
    return null;
  }
  const { dir: stateDir, warning } = state.resolveStateDir(gitState.root);
  if (!stateDir) {
    warnings.push(`${warning}; the stop checks always run`);
    return null;
  }
  const taken = takeSnapshot(gitState.root, stateDir);
  if (taken.warning) warnings.push(taken.warning);
  if (taken.isBaseMissing) warnings.push('baseSha is missing: the diff is taken against HEAD');
  return { root: gitState.root, stateDir, ...taken };
}

function isAlreadyHandled(tracking) {
  if (tracking.isBaseUnreachable) return false;
  const { hash, isEmpty } = tracking.snapshot;
  return isEmpty || state.isDiffValidated(tracking.stateDir, hash) || state.readEscapedHash(tracking.stateDir) === hash;
}

function hasTestEvidence(lastAssistantMessage, testCommand) {
  const message = typeof lastAssistantMessage === 'string' ? lastAssistantMessage : '';
  const commandIndex = message.indexOf(testCommand);
  if (commandIndex < 0) return false;
  const [, ...followingLines] = message.slice(commandIndex + testCommand.length).split(/\r?\n/);
  return followingLines.some((line) => line.replace(/`/g, '').trim() !== '');
}

async function runChecks(commands, root, deadlineAt) {
  let testOutput = '';
  for (const name of CHECK_NAMES.filter((checkName) => commands[checkName])) {
    const result = await runCommand(commands[name], { cwd: root, deadlineAt });
    if (result.timedOut) return { blockReason: `timeout: the ${name} command (${commands[name]}) did not finish within the stop deadline.` };
    if (result.status !== 0) {
      return { blockReason: `The ${name} command failed (${commands[name]}).\n${tailLines(result.output, OUTPUT_TAIL_LINES)}` };
    }
    if (name === 'test') testOutput = result.output;
  }
  return { testOutput };
}

function buildMissingEvidenceReason(testCommand, testOutput) {
  return [
    'Tests pass, but the final message must report the test command and its output.',
    `Test command run by the hook: ${testCommand}`,
    `Output tail:\n${tailLines(testOutput, OUTPUT_TAIL_LINES)}`,
  ].join('\n');
}

// Hook point for the judge/review verdict gate: returns a block reason, or null when nothing blocks.
function findGateBlockReason() {
  return null;
}

function recordValidation(tracking, validatedHash, warnings) {
  const { root, stateDir } = tracking;
  state.markDiffValidated(stateDir, validatedHash);
  const postChecks = takeSnapshot(root, stateDir).snapshot;
  if (postChecks.hash !== validatedHash) {
    warnings.push('the checks changed files: the diff after the checks is registered as validated too');
    state.markDiffValidated(stateDir, postChecks.hash);
  }
  const newBaseSha = state.advanceBaseSha(root, stateDir);
  state.markDiffValidated(stateDir, state.getDiffSnapshot(root, newBaseSha).hash);
  state.deleteDiffFiles(stateDir);
}

function finish(output, warnings) {
  if (output) return buildStopBlock([output.reason, ...warnings.map((warning) => `Warning: ${warning}`)].join('\n'));
  if (warnings.length > 0) process.stderr.write(`${warnings.join('\n')}\n`);
  return null;
}

async function runStopChecks(input, config, tracking, warnings) {
  const hash = tracking?.snapshot.hash;
  const isGreenCached = tracking && !tracking.isBaseUnreachable && state.areChecksGreen(tracking.stateDir, hash);
  if (!isGreenCached) {
    const root = tracking?.root || config.projectRoot;
    const { blockReason, testOutput } = await runChecks(config.commands, root, Date.now() + getDeadlineMs());
    if (blockReason) return { reason: blockReason };
    const testCommand = config.commands.test;
    if (testCommand && !hasTestEvidence(input.last_assistant_message, testCommand)) {
      return { reason: buildMissingEvidenceReason(testCommand, testOutput) };
    }
    if (tracking) state.markChecksGreen(tracking.stateDir, hash);
  }
  const gateReason = findGateBlockReason(tracking);
  if (gateReason) return { reason: gateReason };
  if (tracking) recordValidation(tracking, hash, warnings);
  return null;
}

async function handleStop(input) {
  const workingDirectory = input.cwd || process.cwd();
  const gitState = state.getGitState(workingDirectory);
  const projectRoot = gitState.root || path.resolve(workingDirectory);
  const config = { ...loadConfig(projectRoot), projectRoot };
  if (config.level !== 'full') return null;

  const warnings = [];
  const tracking = openDiffTracking(gitState, warnings);
  if (tracking && isAlreadyHandled(tracking)) return finish(null, warnings);
  return finish(await runStopChecks(input, config, tracking, warnings), warnings);
}

runHookAsync(handleStop);
