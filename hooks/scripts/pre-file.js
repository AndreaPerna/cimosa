'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { runSecurityHook, buildPreToolUseDeny, buildPreToolUseAsk } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const { getProjectRoot, resolveStateDir, getDiffsDir } = require('./lib/state');
const { normalizePath, isSensitivePath } = require('./lib/match');

const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const DIFF_READER_AGENT_TYPE = /^cimosa:(anti-cheat-judge|reviewer-(correctness|tests))$/;
const CONFIG_FILE_SUFFIX = '/.cimosa/config.json';
const CLAUDE_SETTINGS_FILE = /\/\.claude\/settings[^/]*\.json$/;

// Grep's pattern is a content regex, not a path: only Glob's pattern is a path-like input.
function collectPathInputs(toolName, toolInput) {
  const input = toolInput || {};
  const globPattern = toolName === 'Glob' ? input.pattern : undefined;
  return [input.file_path, input.notebook_path, input.path, input.glob, globPattern].filter((value) => typeof value === 'string' && value !== '');
}

function readLinkTarget(filePath) {
  try {
    return path.resolve(path.dirname(filePath), fs.readlinkSync(filePath));
  } catch {
    return null;
  }
}

// Also resolves paths that do not exist yet (new files, glob patterns, dangling links) through their existing parents.
function resolveLinks(filePath) {
  try {
    return fs.realpathSync.native(filePath);
  } catch (error) {
    const linkTarget = error.code === 'ENOENT' ? readLinkTarget(filePath) : null;
    if (linkTarget) return resolveLinks(linkTarget);
    const parent = path.dirname(filePath);
    return parent === filePath ? filePath : path.join(resolveLinks(parent), path.basename(filePath));
  }
}

function toComparable(absolutePath) {
  const normalized = normalizePath(absolutePath);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function toComparablePath(workingDirectory, filePath) {
  return toComparable(resolveLinks(path.resolve(workingDirectory, filePath)));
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
    if (target.endsWith(CONFIG_FILE_SUFFIX)) return 'This changes the cimosa plugin configuration (.cimosa/config.json), including the rule level.';
    if (pluginRoot && isInside(toComparablePath(process.cwd(), pluginRoot), target)) return 'This writes inside the cimosa plugin directory.';
    if (CLAUDE_SETTINGS_FILE.test(target)) return 'This changes a Claude Code settings file.';
  }
  return null;
}

function decideStateAccess(input, targets, workingDirectory) {
  if (!isFullLevel(workingDirectory)) return null;
  if (isAllowedDiffRead(input, targets, workingDirectory)) return null;
  return buildPreToolUseDeny('The cimosa plugin state directory is protected and cannot be accessed with file tools.');
}

function decideFileAccess(input) {
  const pathInputs = collectPathInputs(input.tool_name, input.tool_input);
  if (pathInputs.length === 0) return null;
  const workingDirectory = input.cwd || process.cwd();
  const targets = pathInputs.map((value) => toComparablePath(workingDirectory, value));
  if ([...pathInputs, ...targets].some(isSensitivePath)) return buildPreToolUseDeny('Sensitive files (.env, keys, credentials, .git) cannot be accessed.');

  const stateRoot = getStateRoot(workingDirectory);
  if (stateRoot && targets.some((target) => isInside(stateRoot, target))) return decideStateAccess(input, targets, workingDirectory);

  if (!WRITE_TOOLS.has(input.tool_name) || !isFullLevel(workingDirectory)) return null;
  const writtenPaths = pathInputs.map((value) => toComparable(path.resolve(workingDirectory, value)));
  const askReason = findFullLevelAskReason([...writtenPaths, ...targets]);
  return askReason ? buildPreToolUseAsk(askReason) : null;
}

runSecurityHook(decideFileAccess);
