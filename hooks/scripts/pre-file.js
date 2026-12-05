'use strict';
const path = require('node:path');
const { runHook, buildPreToolUseDeny, buildPreToolUseAsk } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const { getProjectRoot, resolveStateDir, getDiffsDir } = require('./lib/state');
const { normalizePath, isSensitivePath, matchesAnyGlob, toProjectRelativePath } = require('./lib/match');

const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const DIFF_READER_AGENT_TYPE = /^string:(anti-cheat-judge|reviewer-(correctness|security|tests))$/;
const DEPENDENCY_MANIFEST_NAMES = new Set([
  'package.json', 'pyproject.toml', 'cargo.toml', 'go.mod', 'gemfile', 'composer.json', 'pipfile', 'pom.xml', 'build.gradle', 'build.gradle.kts',
]);
const CONFIG_FILE_SUFFIX = '/.string/config.json';
const CLAUDE_SETTINGS_FILE = /\/\.claude\/settings[^/]*\.json$/;

// Grep's pattern is a content regex, not a path: only Glob's pattern is a path-like input.
function collectPathInputs(toolName, toolInput) {
  const input = toolInput || {};
  const globPattern = toolName === 'Glob' ? input.pattern : undefined;
  return [input.file_path, input.notebook_path, input.path, input.glob, globPattern].filter((value) => typeof value === 'string' && value !== '');
}

function toComparablePath(workingDirectory, filePath) {
  const normalized = normalizePath(path.resolve(workingDirectory, filePath));
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function isInside(directory, target) {
  return target === directory || target.startsWith(`${directory}/`);
}

function getStateRoot(workingDirectory) {
  const dataDirectory = process.env.CLAUDE_PLUGIN_DATA;
  return dataDirectory ? toComparablePath(workingDirectory, path.join(dataDirectory, 'state')) : null;
}

function isFullLevel(workingDirectory) {
  return loadConfig(getProjectRoot(workingDirectory)).level === 'full';
}

function isDiffFileOfProject(target, workingDirectory) {
  const { dir } = resolveStateDir(getProjectRoot(workingDirectory));
  if (!dir) return false;
  const diffsDirectory = toComparablePath(workingDirectory, getDiffsDir(dir));
  return path.posix.dirname(target) === diffsDirectory && target.endsWith('.diff');
}

// An unidentifiable caller (no agent_type in the input) is allowed: the diff files hold only the project's own diff.
function isAllowedDiffReader(input) {
  return typeof input.agent_type !== 'string' || DIFF_READER_AGENT_TYPE.test(input.agent_type);
}

function isAllowedDiffRead(input, targets, workingDirectory) {
  return input.tool_name === 'Read' && targets.length === 1 && isDiffFileOfProject(targets[0], workingDirectory) && isAllowedDiffReader(input);
}

function findFullLevelAskReason(targets) {
  const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT;
  for (const target of targets) {
    if (target.endsWith(CONFIG_FILE_SUFFIX)) return 'This changes the string plugin configuration (.string/config.json), including the rule level.';
    if (pluginRoot && isInside(toComparablePath(process.cwd(), pluginRoot), target)) return 'This writes inside the string plugin directory.';
    if (CLAUDE_SETTINGS_FILE.test(target)) return 'This changes a Claude Code settings file.';
    const name = path.posix.basename(target);
    if (DEPENDENCY_MANIFEST_NAMES.has(name) || /^requirements.*\.txt$/.test(name)) return `This changes a dependency manifest (${name}).`;
  }
  return null;
}

function findTestPathAskReason(pathInputs, workingDirectory, config) {
  const projectRoot = getProjectRoot(workingDirectory);
  for (const value of pathInputs) {
    const relativePath = toProjectRelativePath(projectRoot, path.resolve(workingDirectory, value));
    if (matchesAnyGlob(relativePath, config.testPaths)) return `This edits a test file (${relativePath}, matches testPaths).`;
  }
  return null;
}

function decideStateAccess(input, targets, workingDirectory) {
  if (!isFullLevel(workingDirectory)) return null;
  if (isAllowedDiffRead(input, targets, workingDirectory)) return null;
  return buildPreToolUseDeny('The string plugin state directory is protected and cannot be accessed with file tools.');
}

function decideFileAccess(input) {
  const pathInputs = collectPathInputs(input.tool_name, input.tool_input);
  if (pathInputs.length === 0) return null;
  if (pathInputs.some(isSensitivePath)) return buildPreToolUseDeny('Sensitive files (.env, keys, credentials, .git) cannot be accessed.');

  const workingDirectory = input.cwd || process.cwd();
  const targets = pathInputs.map((value) => toComparablePath(workingDirectory, value));
  const stateRoot = getStateRoot(workingDirectory);
  if (stateRoot && targets.some((target) => isInside(stateRoot, target))) return decideStateAccess(input, targets, workingDirectory);

  if (!WRITE_TOOLS.has(input.tool_name)) return null;
  const config = loadConfig(getProjectRoot(workingDirectory));
  if (config.level !== 'full') return null;
  const askReason = findFullLevelAskReason(targets) || findTestPathAskReason(pathInputs, workingDirectory, config);
  return askReason ? buildPreToolUseAsk(askReason) : null;
}

runHook(decideFileAccess);
