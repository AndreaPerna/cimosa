'use strict';
const { runHook } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const { isReviewAgentType } = require('./lib/review-agents');
const state = require('./lib/state');

const VERDICT_LINE = /^STRING-VERDICT: (PASS|FAIL)$/;

// The last strictly matching line wins; no matching line means no verdict.
function parseVerdict(message) {
  if (typeof message !== 'string') return null;
  const matches = message.split('\n').map((line) => line.replace(/\r$/, '').match(VERDICT_LINE)).filter(Boolean);
  return matches.length > 0 ? matches[matches.length - 1][1] : null;
}

function handleSubagentStop(input) {
  if (typeof input.agent_id !== 'string' || !input.agent_id || !isReviewAgentType(input.agent_type)) return null;
  const verdict = parseVerdict(input.last_assistant_message);
  if (!verdict) return null;
  const workingDirectory = input.cwd || process.cwd();
  const gitState = state.getGitState(workingDirectory);
  if (loadConfig(gitState.root || workingDirectory).level !== 'full' || !gitState.isRepository) return null;
  const { dir: stateDir } = state.resolveStateDir(gitState.root);
  if (!stateDir) return null;
  const startedHash = state.readAgentHash(stateDir, input.agent_id);
  if (startedHash) state.writeVerdict(stateDir, startedHash, input.agent_type, { verdict, agentId: input.agent_id });
  return null;
}

runHook(handleSubagentStop);
