'use strict';
const { runHook } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const state = require('./lib/state');

// Records the code as it is when the user sends a prompt, so the Stop hook can tell whether the turn changed it.
// A turn still open keeps its record: this event also fires for subagent reports, and an interrupted turn never closes.
function openTurn(root, sessionId, env) {
  const config = loadConfig(root);
  if (config.level !== 'full' || !state.getGitState(root).isRepository) return;
  const { dir: stateDir } = state.resolveStateDir(root, env);
  if (!stateDir || state.readTurn(stateDir, sessionId)?.isOpen) return;
  const code = state.getCodeSnapshot(root, stateDir, config.testPaths);
  state.writeTurn(stateDir, sessionId, { hash: code?.hash ?? null, isOpen: true });
  if (!state.readBaseSha(stateDir)) state.writeBaseSha(stateDir, state.getHeadSha(root) || state.EMPTY_TREE_SHA);
}

function run(input, { cwd, env }) {
  if (!input.session_id) return null;
  const currentRoot = state.getProjectRoot(input.cwd || cwd);
  if (loadConfig(currentRoot).level === 'full') state.rememberSessionRoot(input.session_id, currentRoot, env);
  for (const root of state.listSessionRoots(input.session_id, currentRoot, env)) openTurn(root, input.session_id, env);
  return null;
}

module.exports = { run };
if (require.main === module) runHook((input) => run(input, { cwd: process.cwd(), env: process.env }));
