'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runHook, buildAdditionalContext } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const state = require('./lib/state');

const MAX_CONTEXT_LENGTH = 1900;
const PONYTAIL_WARNING =
  'ponytail plugin not enabled: minimal-change guidance is missing (recommended, see README).';

const CORE_RULES = [
  'Core rules: minimal change (ponytail); research, plan, then implement for non-trivial work;',
  'failing test first; one writer, subagents are read-only; no AI attribution in commits;',
  'done = checks green with the test command and its output reported. Skills: /cimosa:level to switch.',
].join(' ');

function getSettingsFiles(projectRoot) {
  return [
    path.join(os.homedir(), '.claude', 'settings.json'),
    path.join(projectRoot, '.claude', 'settings.json'),
    path.join(projectRoot, '.claude', 'settings.local.json'),
  ];
}

function hasPonytailEnabled(settingsFile) {
  try {
    const { enabledPlugins } = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    return Object.entries(enabledPlugins || {}).some(([key, enabled]) => key.startsWith('ponytail@') && enabled !== false);
  } catch {
    return false;
  }
}

function isPonytailEnabled(projectRoot) {
  return getSettingsFiles(projectRoot).some(hasPonytailEnabled);
}

// Sets baseSha only when none exists; returns the warnings that apply to the git/state setup.
function initializeBaseSha(workingDirectory) {
  const gitState = state.getGitState(workingDirectory);
  if (!gitState.isRepository) return ['not a git repository: git-dependent rules are disabled'];
  const { dir: stateDir, warning } = state.resolveStateDir(gitState.root);
  if (!stateDir) return [warning];
  if (!state.readBaseSha(stateDir)) {
    state.writeBaseSha(stateDir, state.getHeadSha(gitState.root) || state.EMPTY_TREE_SHA);
  }
  return [];
}

function initializeBaseShaSafely(workingDirectory) {
  try {
    return initializeBaseSha(workingDirectory);
  } catch (error) {
    return [`state setup failed: ${error.message}`];
  }
}

function buildContext(level, warnings) {
  const lines = [`cimosa plugin active, level: ${level}.`, CORE_RULES, ...warnings.map((warning) => `Warning: ${warning}`)];
  return lines.join('\n').slice(0, MAX_CONTEXT_LENGTH);
}

function handleSessionStart(input) {
  const workingDirectory = input.cwd || process.cwd();
  const projectRoot = state.getProjectRoot(workingDirectory);
  const config = loadConfig(projectRoot);
  const warnings = [...config.warnings];
  const setupWarnings = initializeBaseShaSafely(workingDirectory);
  if (config.level === 'full') warnings.push(...setupWarnings);
  if (!isPonytailEnabled(projectRoot)) warnings.push(PONYTAIL_WARNING);
  return buildAdditionalContext('SessionStart', buildContext(config.level, warnings));
}

runHook(handleSessionStart);
