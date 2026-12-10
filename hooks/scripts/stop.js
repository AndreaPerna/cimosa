'use strict';
const { runHookAsync, buildStopBlock } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const { runCommand, tailLines } = require('./lib/command-runner');
const { REVIEW_AGENT_TYPES } = require('./lib/review-agents');
const state = require('./lib/state');

const CHECK_NAMES = ['lint', 'typecheck', 'architecture', 'test'];
const OUTPUT_TAIL_LINES = 30;
const COMMAND_FAILED = 'commandFailed';
const REVIEW_ROUND_FAILED = 'reviewRoundFailed';
const VERDICT_MISSING = 'verdictMissing';
const REVIEW_RUNNING = 'reviewRunning';
const RELEASABLE_KINDS = [COMMAND_FAILED, REVIEW_ROUND_FAILED, VERDICT_MISSING];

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
  return { root: gitState.root, stateDir, ...taken };
}

// False when the snapshot may leave changes out: then nothing recorded for it counts.
const isTrusted = ({ snapshot, isBaseLost }) => snapshot.isReliable && !isBaseLost;

function isAlreadyHandled(tracking) {
  if (!isTrusted(tracking)) return false;
  const { hash, isEmpty } = tracking.snapshot;
  return isEmpty || state.isDiffValidated(tracking.stateDir, hash) || state.readEscapedHash(tracking.stateDir) === hash;
}

// True when the code is the same as when the turn started: checks would say nothing about this turn.
function isTurnWithoutChanges({ stateDir }, sessionId, code) {
  return Boolean(sessionId && code) && state.readTurn(stateDir, sessionId)?.hash === code.hash;
}

// The pending work stays unvalidated: the next turn that changes code checks all of it.
function buildPendingWorkNotice({ stateDir }, code) {
  if (code.isEmpty || state.isDiffValidated(stateDir, code.hash)) return null;
  return { systemMessage: 'Earlier changes in this project are NOT validated yet. This turn changed no code, so the checks did not run; they run at the end of the next turn that does.' };
}

// A running subagent can still change files, so its turn stays open and keeps the snapshot taken at the start.
function closeTurn({ root, stateDir }, input, testPaths) {
  const tasks = Array.isArray(input.background_tasks) ? input.background_tasks : [];
  if (!input.session_id || tasks.some((task) => task?.type === 'subagent' && task.status === 'running')) return;
  const code = state.getCodeSnapshot(root, stateDir, testPaths);
  state.writeTurn(stateDir, input.session_id, { hash: code?.hash ?? null, isOpen: false });
}

function hasTestEvidence(lastAssistantMessage, testCommand) {
  const message = typeof lastAssistantMessage === 'string' ? lastAssistantMessage : '';
  const commandIndex = message.indexOf(testCommand);
  if (commandIndex < 0) return false;
  const [, ...followingLines] = message.slice(commandIndex + testCommand.length).split(/\r?\n/);
  return followingLines.some((line) => line.replace(/`/g, '').trim() !== '');
}

async function runChecks(commands, root) {
  let testOutput = '';
  for (const name of CHECK_NAMES.filter((checkName) => commands[checkName])) {
    const result = await runCommand(commands[name], { cwd: root });
    const blockCause = `command:${commands[name]}`;
    if (result.status !== 0) {
      return { blockReason: `The ${name} command failed (${commands[name]}).\n${tailLines(result.output, OUTPUT_TAIL_LINES)}`, blockKind: COMMAND_FAILED, blockCause };
    }
    if (name === 'test') testOutput = result.output;
  }
  return { testOutput };
}

function buildMissingEvidenceReason(testCommand, testOutput) {
  return [
    'Tests pass, but the final message must report the test command and its output; copy them from the needle report.',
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

// One counted round per review hash; the third consecutive failed round blocks once and lets only this exact diff escape.
function findFailedRoundReason(stateDir, reviewHash, escapableHash, failedAgentTypes) {
  if (state.claimFailedRound(stateDir, reviewHash)) {
    const failedRounds = state.readFailedRounds(stateDir) + 1;
    if (failedRounds >= MAX_FAILED_ROUNDS) {
      state.writeEscapedHash(stateDir, escapableHash);
      state.writeFailedRounds(stateDir, 0);
      return buildRethinkReason(failedAgentTypes);
    }
    state.writeFailedRounds(stateDir, failedRounds);
  }
  return `The review round failed for the current diff: ${failedAgentTypes.join(', ')} returned CIMOSA-VERDICT: FAIL. Fix the findings, re-run the checks, then run all three review agents again.`;
}

// Running means listed by Claude Code as a running subagent and recorded at its start on this same review hash.
function isReviewerRunning(agentType, { stateDir, review }, backgroundTasks) {
  return Array.isArray(backgroundTasks) && backgroundTasks.some((task) =>
    task?.type === 'subagent' && task.status === 'running' && task.agent_type === agentType
    && typeof task.id === 'string' && state.readAgentHash(stateDir, task.id) === review.hash);
}

// Returns { reason, kind?, cause? }, or null when the three verdicts for the review hash are PASS, no review is needed or the gate cannot apply.
function findGateBlockReason(tracking, backgroundTasks) {
  if (!tracking || tracking.review.isEmpty) return null;
  const { stateDir, review } = tracking;
  const verdicts = REVIEW_AGENT_TYPES.map((agentType) => ({ agentType, record: state.readVerdict(stateDir, review.hash, agentType) }));
  const missing = verdicts.filter(({ record }) => !record).map(({ agentType }) => agentType);
  const failed = verdicts.filter(({ record }) => record && record.verdict !== 'PASS').map(({ agentType }) => agentType);
  if (missing.length === 0 && failed.length === 0) return null;
  if (failed.length === 0 && state.isReviewed(stateDir, review.hash)) return null;
  if (missing.length > 0) {
    if (failed.length === 0 && missing.every((agentType) => isReviewerRunning(agentType, tracking, backgroundTasks))) {
      return { reason: `The review is in progress (${missing.join(', ')}): this work is NOT validated yet. The gate applies again when the reviewers finish.`, kind: REVIEW_RUNNING };
    }
    return {
      reason: `No verdict for the current diff from: ${missing.join(', ')}. Run them now (each receives the diff from a hook) and end with the verdict line; a verdict for an earlier diff does not count.`,
      kind: VERDICT_MISSING,
      cause: `missing:${missing.join(',')}`,
    };
  }
  const reason = findFailedRoundReason(stateDir, review.hash, tracking.snapshot.hash, failed);
  const isPlainRoundFailure = reason.startsWith('The review round failed');
  return { reason, kind: isPlainRoundFailure ? REVIEW_ROUND_FAILED : null, cause: `reviewers:${[...failed].sort().join(',')}` };
}

function recordValidation({ root, stateDir, snapshot }, testPaths) {
  state.markDiffValidated(stateDir, snapshot.hash);
  state.writeFailedRounds(stateDir, 0);
  const newBaseSha = state.advanceBaseSha(root, stateDir);
  state.markDiffValidated(stateDir, state.getDiffSnapshot(root, newBaseSha).hash);
  state.markReviewed(stateDir, state.getReviewSnapshot(root, stateDir, testPaths).hash);
  const code = state.getCodeSnapshot(root, stateDir, testPaths);
  if (code) state.markDiffValidated(stateDir, code.hash);
  state.deleteDiffFiles(stateDir);
}

function buildReleaseMessage(output, warnings) {
  return [
    'WARNING: this work is NOT validated. The Stop checks failed again with the same cause on an unchanged diff, so the agent was allowed to stop. Review the change yourself before relying on it.',
    output.reason,
    ...warnings.map((warning) => `Warning: ${warning}`),
  ].join('\n');
}

// Remembers the block; the same releasable block again, in the same stop chain on the same diff, is a release.
function isNoProgressRepeat(input, tracking, output) {
  if (!tracking) return false;
  const { stateDir, snapshot } = tracking;
  const previous = state.readLastStopBlock(stateDir);
  state.clearLastStopBlock(stateDir);
  if (!output || !RELEASABLE_KINDS.includes(output.kind)) return false;
  const isRepeat = input.stop_hook_active === true && previous !== null
    && previous.kind === output.kind && previous.cause === output.cause && previous.hash === snapshot.hash;
  if (!isRepeat) state.writeLastStopBlock(stateDir, { kind: output.kind, cause: output.cause, hash: snapshot.hash });
  return isRepeat;
}

function finish(output, warnings, isRelease = false) {
  if (isRelease) return { systemMessage: buildReleaseMessage(output, warnings) };
  if (output) {
    const message = [output.reason, ...warnings.map((warning) => `Warning: ${warning}`)].join('\n');
    return output.kind === REVIEW_RUNNING ? { systemMessage: message } : buildStopBlock(message);
  }
  if (warnings.length > 0) process.stderr.write(`${warnings.join('\n')}\n`);
  return null;
}

const MAX_CHECK_RUNS = 2;

// Files can change while the checks run (a fixer, a snapshot, a subagent): the checks run once more on the result, and the review applies to it.
async function runChecksOnStableFiles(config, tracking, warnings) {
  const root = tracking?.root || config.projectRoot;
  for (let run = 1; ; run += 1) {
    const result = await runChecks(config.commands, root);
    if (result.blockReason || !tracking) return result;
    const hashBeforeRun = tracking.snapshot.hash;
    Object.assign(tracking, state.takeDiffSnapshot(root, tracking.stateDir), { review: state.getReviewSnapshot(root, tracking.stateDir, config.testPaths) });
    if (tracking.snapshot.hash === hashBeforeRun) return result;
    if (run === MAX_CHECK_RUNS) {
      warnings.push('the checks change files every time they run, or the files were edited meanwhile: the last changes were not checked by them');
      return result;
    }
  }
}

async function runStopChecks(input, config, tracking, warnings) {
  if (tracking?.snapshot.isFailed) {
    return { reason: 'git cannot compute the changes of this project, so they cannot be checked or reviewed. Run git diff to see the error and fix its cause.', kind: COMMAND_FAILED, cause: 'git diff' };
  }
  if (!tracking || !isTrusted(tracking) || !state.areChecksGreen(tracking.stateDir, tracking.snapshot.hash)) {
    const { blockReason, blockKind, blockCause, testOutput } = await runChecksOnStableFiles(config, tracking, warnings);
    if (blockReason) return { reason: blockReason, kind: blockKind, cause: blockCause };
    const testCommand = config.commands.test;
    if (testCommand && !hasTestEvidence(input.last_assistant_message, testCommand)) {
      return { reason: buildMissingEvidenceReason(testCommand, testOutput) };
    }
    if (tracking) state.markChecksGreen(tracking.stateDir, tracking.snapshot.hash);
  }
  const gateBlock = findGateBlockReason(tracking, input.background_tasks);
  if (gateBlock) return gateBlock;
  if (tracking) recordValidation(tracking, config.testPaths);
  return null;
}

const LOST_BASE_NOTICE = 'Cimosa lost the starting point of this project (the last validated commit), so it compared the files with the latest commit. Commits made since the last validated state were NOT reviewed.';

async function decideStop(input, config, tracking, warnings) {
  if (tracking && isAlreadyHandled(tracking)) return finish(null, warnings);
  if (tracking) {
    const code = state.getCodeSnapshot(tracking.root, tracking.stateDir, config.testPaths);
    if (isTurnWithoutChanges(tracking, input.session_id, code)) return buildPendingWorkNotice(tracking, code);
    tracking.review = state.getReviewSnapshot(tracking.root, tracking.stateDir, config.testPaths);
  }
  const output = await runStopChecks(input, config, tracking, warnings);
  const decision = finish(output, warnings, isNoProgressRepeat(input, tracking, output));
  return !output && tracking?.isBaseLost ? { systemMessage: LOST_BASE_NOTICE } : decision;
}

async function decideProject(input, projectRoot) {
  const config = { ...loadConfig(projectRoot), projectRoot };
  if (config.level !== 'full') return null;
  const warnings = [];
  const tracking = openDiffTracking(state.getGitState(projectRoot), warnings);
  const decision = await decideStop(input, config, tracking, warnings);
  if (tracking && decision?.decision !== 'block') closeTurn(tracking, input, config.testPaths);
  return decision;
}

// Checks the projects where the session received a prompt, then the one of the current directory.
async function handleStop(input) {
  const currentRoot = state.getProjectRoot(input.cwd || process.cwd());
  const messages = [];
  for (const root of state.listSessionRoots(input.session_id, currentRoot)) {
    const decision = await decideProject(input, root);
    const location = root === currentRoot ? '' : `Project ${root} (go back to that directory before running commands or reviewers):\n`;
    if (decision?.decision === 'block') return buildStopBlock(location + decision.reason);
    if (decision) messages.push(location + decision.systemMessage);
  }
  return messages.length > 0 ? { systemMessage: messages.join('\n') } : null;
}

runHookAsync(handleStop);
