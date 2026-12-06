'use strict';
const { loadConfig } = require('./config');
const { isReviewAgentType } = require('./review-agents');
const state = require('./state');

const VERDICT_LINE = /^STRING-VERDICT: (PASS|FAIL)$/;

// The last strictly matching line wins; no matching line means no verdict.
function parseVerdict(message) {
  if (typeof message !== 'string') return null;
  const matches = message.split('\n').map((line) => line.replace(/\r$/, '').match(VERDICT_LINE)).filter(Boolean);
  return matches.length > 0 ? matches[matches.length - 1][1] : null;
}

// Records the verdict in a reviewer's handback report or final message, under the hash saved when it started.
// An agent can send both: a message without a verdict changes nothing, and its FAIL is never replaced by its own PASS.
function recordVerdict(input, message) {
  if (typeof input.agent_id !== 'string' || !input.agent_id || !isReviewAgentType(input.agent_type)) return;
  const verdict = parseVerdict(message);
  if (!verdict) return;
  const workingDirectory = input.cwd || process.cwd();
  const gitState = state.getGitState(workingDirectory);
  if (loadConfig(gitState.root || workingDirectory).level !== 'full' || !gitState.isRepository) return;
  const { dir: stateDir } = state.resolveStateDir(gitState.root);
  if (!stateDir) return;
  const startedHash = state.readAgentHash(stateDir, input.agent_id);
  if (!startedHash) return;
  const previous = state.readVerdict(stateDir, startedHash, input.agent_type);
  if (previous?.agentId === input.agent_id && previous.verdict === 'FAIL') return;
  state.writeVerdict(stateDir, startedHash, input.agent_type, { verdict, agentId: input.agent_id });
}

module.exports = { recordVerdict };
