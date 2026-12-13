'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { runSecurityHook, buildPreToolUseDeny, buildPreToolUseAsk } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const { getProjectRoot, resolveStateDir, getDiffsDir } = require('./lib/state');
const { homeDirOf, normalizePath, isSensitivePath, isSensitiveGlob } = require('./lib/match');
const { isReviewExempt } = require('./lib/review-exemption');

const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const DIFF_READER_AGENT_TYPE = /^cimosa:(anti-cheat-judge|reviewer-(correctness|tests))$/;
const CONFIG_FILE_SUFFIX = '/.cimosa/config.json';
const CLAUDE_SETTINGS_FILE = /\/\.claude\/settings[^/]*\.json$/;
const CLAUDE_AGENT_FILE = /\/\.claude\/agents\//;
const MAIN_SESSION_WRITE_REASON = 'Cimosa: the main session does not edit code. Launch the cimosa:needle subagent with a brief.';
const MAIN_SESSION_READ_REASON = 'Cimosa: the coordinator does not read code. Ask the cimosa:needle subagent, which reads and changes it.';

// Grep's pattern is a content regex, not a path: only Glob's pattern is a path-like input.
function collectInputs(toolName, toolInput, env) {
  const input = toolInput || {};
  const keepText = (values) => values.filter((value) => typeof value === 'string' && value !== '');
  const globs = keepText([input.glob, toolName === 'Glob' ? input.pattern : undefined]);
  const paths = keepText([input.file_path, input.notebook_path, input.path, ...globs.filter((glob) => !glob.startsWith('!'))]);
  return { globs, paths: paths.map((value) => value.replace(/^~(?=$|[\\/])/, () => homeDirOf(env))) };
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

function getStateRoot(workingDirectory, env) {
  const dataDirectory = env.CLAUDE_PLUGIN_DATA;
  return dataDirectory ? toComparablePath(workingDirectory, path.join(dataDirectory, 'state')) : null;
}

// projectRoot below is a function: the git lookup runs only when a decision needs it.
function isFullLevel(projectRoot) {
  return loadConfig(projectRoot()).level === 'full';
}

function isDiffFileOfProject(target, workingDirectory, env, projectRoot) {
  const { dir } = resolveStateDir(projectRoot(), env);
  if (!dir) return false;
  const diffsDirectory = toComparablePath(workingDirectory, getDiffsDir(dir));
  return path.posix.dirname(target) === diffsDirectory && target.endsWith('.diff');
}

// An unidentifiable caller (no agent_type in the input) is allowed: the diff files hold only the project's own diff.
function isAllowedDiffReader(input) {
  return typeof input.agent_type !== 'string' || DIFF_READER_AGENT_TYPE.test(input.agent_type);
}

function isAllowedDiffRead(input, targets, workingDirectory, env, projectRoot) {
  return input.tool_name === 'Read' && targets.length === 1 && isDiffFileOfProject(targets[0], workingDirectory, env, projectRoot) && isAllowedDiffReader(input);
}

// The main session (no agent_type) edits only documents, exempt config files and files outside the project: the needle writes the rest.
function isMainSessionDenied(input, paths, workingDirectory, projectRoot) {
  if (typeof input.agent_type === 'string') return false;
  const projectDirectory = projectRoot();
  const root = toComparablePath(workingDirectory, projectDirectory);
  const { testPaths } = loadConfig(projectDirectory);
  return paths.some((target) => isInside(root, target)
    && !isReviewExempt({ file: target.slice(root.length + 1), oldMode: '100644', newMode: '100644' }, testPaths));
}

// The main session reads only documents, exempt config files and files outside the project. A Grep with no path searches the working directory; its glob and type only filter.
function getMainSessionReadTargets(input, targets, workingDirectory, env) {
  if (input.tool_name === 'Read') return targets;
  if (input.tool_name !== 'Grep') return [];
  const searched = input.tool_input?.path;
  return [toComparablePath(workingDirectory, typeof searched === 'string' && searched !== '' ? searched.replace(/^~(?=$|[\/])/, () => homeDirOf(env)) : '.')];
}

function findFullLevelAskReason(targets, { cwd, env }) {
  const pluginRoot = env.CLAUDE_PLUGIN_ROOT;
  for (const target of targets) {
    if (pluginRoot && isInside(toComparablePath(cwd, pluginRoot), target)) return 'This writes inside the cimosa plugin directory.';
    if (CLAUDE_SETTINGS_FILE.test(target)) return 'This changes a Claude Code settings file.';
    if (CLAUDE_AGENT_FILE.test(target)) return 'This changes a Claude Code agent: one could take the place of a cimosa reviewer.';
  }
  return null;
}

function decideStateAccess(input, targets, workingDirectory, env, projectRoot) {
  if (isAllowedDiffRead(input, targets, workingDirectory, env, projectRoot)) return null;
  return buildPreToolUseDeny('The cimosa plugin state directory is protected and cannot be accessed with file tools.');
}

function run(input, context) {
  const { env } = context;
  const { globs, paths: pathInputs } = collectInputs(input.tool_name, input.tool_input, env);
  if (pathInputs.length === 0 && globs.length === 0 && input.tool_name !== 'Grep') return null;
  const workingDirectory = input.cwd || context.cwd;
  // context.projectRoot lets in-process tests skip the git lookup.
  let root = context.projectRoot;
  const projectRoot = () => (root ??= getProjectRoot(workingDirectory));
  const targets = pathInputs.map((value) => toComparablePath(workingDirectory, value));
  if ([...pathInputs, ...targets].some(isSensitivePath) || globs.some(isSensitiveGlob)) return buildPreToolUseDeny('Sensitive files (.env, keys, credentials, .git) cannot be accessed.');

  const stateRoot = getStateRoot(workingDirectory, env);
  if (stateRoot && targets.some((target) => isInside(stateRoot, target))) return decideStateAccess(input, targets, workingDirectory, env, projectRoot);

  if (isMainSessionDenied(input, getMainSessionReadTargets(input, targets, workingDirectory, env), workingDirectory, projectRoot)) return buildPreToolUseDeny(MAIN_SESSION_READ_REASON);

  if (!WRITE_TOOLS.has(input.tool_name)) return null;
  const writtenPaths = [...pathInputs.map((value) => toComparable(path.resolve(workingDirectory, value))), ...targets];
  // At every level: the commands in this file are run by the hooks, and it can turn the full level on.
  if (writtenPaths.some((target) => target.endsWith(CONFIG_FILE_SUFFIX))) {
    return buildPreToolUseAsk('This changes the cimosa plugin configuration (.cimosa/config.json): the rule level and the commands that Cimosa runs.');
  }
  if (isMainSessionDenied(input, writtenPaths, workingDirectory, projectRoot)) return buildPreToolUseDeny(MAIN_SESSION_WRITE_REASON);
  const askReason = isFullLevel(projectRoot) ? findFullLevelAskReason(writtenPaths, context) : null;
  return askReason ? buildPreToolUseAsk(askReason) : null;
}

module.exports = { run };
if (require.main === module) runSecurityHook((input) => run(input, { cwd: process.cwd(), env: process.env }));
