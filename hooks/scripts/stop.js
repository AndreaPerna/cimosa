'use strict';
const path = require('node:path');
const { runHookAsync, buildStopBlock } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const { runCommand, tailLines } = require('./lib/command-runner');
const { REVIEW_AGENT_TYPES } = require('./lib/review-agents');
const state = require('./lib/state');

const DEFAULT_DEADLINE_MS = 540000;
const CHECK_NAMES = ['lint', 'typecheck', 'architecture', 'test'];
const OUTPUT_TAIL_LINES = 30;

function getDeadlineMs(env = process.env) {
  const configured = Number.parseInt(env.STRING_STOP_DEADLINE_MS, 10);
  return configured > 0 ? configured : DEFAULT_DEADLINE_MS;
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
  const taken = state.takeDiffSnapshot(gitState.root, stateDir);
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

const MAX_FAILED_ROUNDS = 3;

function buildRethinkReason(failedAgentTypes) {
  return [
    `The review has now failed ${MAX_FAILED_ROUNDS} rounds in a row (failing: ${failedAgentTypes.join(', ')}).`,
    'Stop fixing: tell the user the current approach is not converging and propose rethinking it.',
    'This block is shown once; the next stop on this same diff is let through without validating it.',
  ].join('\n');
}

// One counted round per hash; the third consecutive failed round blocks once and writes escapedHash.
function findFailedRoundReason(stateDir, hash, failedAgentTypes) {
  if (state.claimFailedRound(stateDir, hash)) {
    const failedRounds = state.readFailedRounds(stateDir) + 1;
    if (failedRounds >= MAX_FAILED_ROUNDS) {
      state.writeEscapedHash(stateDir, hash);
      state.writeFailedRounds(stateDir, 0);
      return buildRethinkReason(failedAgentTypes);
    }
    state.writeFailedRounds(stateDir, failedRounds);
  }
  return `The review round failed for the current diff: ${failedAgentTypes.join(', ')} returned STRING-VERDICT: FAIL. Fix the findings, re-run the checks, then run all three review agents again.`;
}

// Returns a block reason, or null when the three verdicts for the current hash are PASS (or the gate cannot apply).
function findGateBlockReason(tracking) {
  if (!tracking) return null;
  const { stateDir, snapshot } = tracking;
  const verdicts = REVIEW_AGENT_TYPES.map((agentType) => ({ agentType, record: state.readVerdict(stateDir, snapshot.hash, agentType) }));
  const missing = verdicts.filter(({ record }) => !record).map(({ agentType }) => agentType);
  if (missing.length > 0) {
    return `No verdict for the current diff from: ${missing.join(', ')}. Run them now (each receives the diff from a hook) and end with the verdict line; a verdict for an earlier diff does not count.`;
  }
  const failed = verdicts.filter(({ record }) => record.verdict !== 'PASS').map(({ agentType }) => agentType);
  return failed.length > 0 ? findFailedRoundReason(stateDir, snapshot.hash, failed) : null;
}

function recordValidation(tracking, validatedHash, warnings) {
  const { root, stateDir } = tracking;
  state.markDiffValidated(stateDir, validatedHash);
  state.writeFailedRounds(stateDir, 0);
  const postChecks = state.takeDiffSnapshot(root, stateDir).snapshot;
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
