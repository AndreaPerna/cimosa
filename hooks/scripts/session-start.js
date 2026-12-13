'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { runHook, buildAdditionalContext } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const { homeDirOf } = require('./lib/match');
const state = require('./lib/state');

const MAX_CONTEXT_LENGTH = 1900;
// Companion plugins, installed by the user. Those with isMcpServer also count when configured as an MCP server of that name.
const RECOMMENDED_PLUGINS = [
  { name: 'ponytail', purpose: 'keeps changes small', install: 'claude plugin marketplace add DietrichGebert/ponytail, then claude plugin install ponytail@ponytail' },
  { name: 'context7', purpose: 'up-to-date library docs', install: 'claude plugin install context7@claude-plugins-official', isMcpServer: true },
  { name: 'playwright', purpose: 'real browser for end-to-end tests', install: 'claude plugin install playwright@claude-plugins-official', isMcpServer: true },
  { name: 'modern-web-guidance', purpose: 'modern web platform guidance for HTML, CSS and browser APIs', install: 'claude plugin marketplace add GoogleChrome/modern-web-guidance, then claude plugin install modern-web-guidance@googlechrome' },
];
const CONTINUED_SESSION_SOURCES = new Set(['resume', 'compact', 'fork']);

// Names the skills because Claude Code drops the descriptions of rarely used ones when many are installed.
const CORE_RULES = [
  'Core rules: minimal change (ponytail); research, plan, then implement for non-trivial work (skill cimosa:plan-workflow);',
  'failing test first (cimosa:test-first), property tests for logic with many inputs (cimosa:property-testing), browser tests for web flows (cimosa:e2e-playwright); you coordinate: you do not read or write code or run tests, cimosa:needle investigates and writes from your brief by goal (Explore, model sonnet, for questions); each brief, corrections too, goes to a new foreground needle with the previous report, never SendMessage; after the review you commit with git add and git commit; no AI attribution;',
  'done = checks green, with the test command and its output copied from the report of the needle. Skills: /cimosa:level to switch.',
].join(' ');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) || {};
  } catch {
    return {};
  }
}

function listEnabledPluginNames(projectRoot, env) {
  const settingsFiles = [
    path.join(homeDirOf(env), '.claude', 'settings.json'),
    path.join(projectRoot, '.claude', 'settings.json'),
    path.join(projectRoot, '.claude', 'settings.local.json'),
  ];
  return settingsFiles.flatMap((file) => Object.entries(readJson(file).enabledPlugins || {}))
    .filter(([, enabled]) => enabled !== false)
    .map(([key]) => key.split('@')[0]);
}

function listMcpServerNames(projectRoot, env) {
  const userConfig = readJson(path.join(homeDirOf(env), '.claude.json'));
  const localConfig = Object.entries(userConfig.projects || {}).find(([directory]) => state.getProjectKey(directory) === state.getProjectKey(projectRoot))?.[1];
  return [userConfig, localConfig, readJson(path.join(projectRoot, '.mcp.json'))].flatMap((config) => Object.keys(config?.mcpServers || {}));
}

function buildRecommendation(projectRoot, env) {
  const pluginNames = listEnabledPluginNames(projectRoot, env);
  const serverNames = listMcpServerNames(projectRoot, env);
  const missing = RECOMMENDED_PLUGINS.filter(({ name, isMcpServer }) => !pluginNames.includes(name) && !(isMcpServer && serverNames.includes(name)));
  if (missing.length === 0) return [];
  return [
    'Cimosa works best with these plugins, which are not in the local settings. Skip any whose skills, tools or MCP server (even still connecting) you already have. If any is left, in your first reply briefly tell the user and offer to install it; install nothing without a yes:',
    ...missing.map(({ name, purpose, install }) => `- ${name} (${purpose}): ${install}`),
  ];
}

// Sets baseSha only when none exists; returns the warnings that apply to the git/state setup.
function initializeBaseSha(workingDirectory, env) {
  const gitState = state.getGitState(workingDirectory);
  if (!gitState.isRepository) return ['not a git repository: git-dependent rules are disabled'];
  const { dir: stateDir, warning } = state.resolveStateDir(gitState.root, env);
  if (!stateDir) return [warning];
  if (!state.readBaseSha(stateDir)) {
    state.writeBaseSha(stateDir, state.getHeadSha(gitState.root) || state.EMPTY_TREE_SHA);
  }
  return [];
}

function initializeBaseShaSafely(workingDirectory, env) {
  try {
    return initializeBaseSha(workingDirectory, env);
  } catch (error) {
    return [`state setup failed: ${error.message}`];
  }
}

const SHAPE_DEFAULT_LEVELS = {
  pyramid: 'unit',
  diamond: 'integration',
};

function buildContext(level, testShape, warnings, recommendation) {
  const shapeLine = `tests: ${testShape}, ${SHAPE_DEFAULT_LEVELS[testShape]}`;
  const lines = [`cimosa plugin active, level: ${level}.`, CORE_RULES, shapeLine, ...warnings.map((warning) => `Warning: ${warning}`), ...recommendation];
  return lines.join('\n').slice(0, MAX_CONTEXT_LENGTH);
}

// context.projectRoot lets in-process tests skip the git lookup of the project root.
function run(input, { cwd, env, projectRoot: knownRoot }) {
  const workingDirectory = input.cwd || cwd;
  const projectRoot = knownRoot || state.getProjectRoot(workingDirectory);
  const config = loadConfig(projectRoot);
  const warnings = [...config.warnings];
  const setupWarnings = initializeBaseShaSafely(workingDirectory, env);
  if (config.level === 'full') warnings.push(...setupWarnings);
  const recommendation = CONTINUED_SESSION_SOURCES.has(input.source) ? [] : buildRecommendation(projectRoot, env);
  return buildAdditionalContext('SessionStart', buildContext(config.level, config.testShape, warnings, recommendation));
}

module.exports = { run };
if (require.main === module) runHook((input) => run(input, { cwd: process.cwd(), env: process.env }));
