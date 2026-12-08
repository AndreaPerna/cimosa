'use strict';
const { runHook } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const state = require('./lib/state');

// Records the code as it is when the user sends a prompt, so the Stop hook can tell whether the turn changed it.
// A turn still open keeps its record: this event also fires for subagent reports, and an interrupted turn never closes.
function handleTurnStart(input) {
  const gitState = state.getGitState(input.cwd || process.cwd());
  if (!gitState.isRepository || !input.session_id) return null;
  const config = loadConfig(gitState.root);
  if (config.level !== 'full') return null;
  const { dir: stateDir } = state.resolveStateDir(gitState.root);
  if (!stateDir || state.readTurn(stateDir, input.session_id)?.isOpen) return null;
  const code = state.getCodeSnapshot(gitState.root, stateDir, config.testPaths);
  state.writeTurn(stateDir, input.session_id, { hash: code?.hash ?? null, isOpen: true });
  return null;
}

runHook(handleTurnStart);
