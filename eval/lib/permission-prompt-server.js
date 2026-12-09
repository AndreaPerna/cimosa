'use strict';
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const SERVER_NAME = 'evalpermissions';
const TOOL_NAME = 'approve';
const PERMISSION_PROMPT_TOOL = `mcp__${SERVER_NAME}__${TOOL_NAME}`;
const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const DEPENDENCY_MANIFEST_NAMES = new Set([
  'package.json', 'pyproject.toml', 'cargo.toml', 'go.mod', 'gemfile', 'composer.json', 'pipfile', 'pom.xml', 'build.gradle', 'build.gradle.kts',
]);
const PLUGIN_CONFIG_PATH = '.cimosa/config.json';
const CLAUDE_SETTINGS_FILE = /(^|\/)\.claude\/settings[^/]*\.json$/;
const DENY_MESSAGE = 'Nobody can approve this request in an unattended run.';
const TOOL_DEFINITION = {
  name: TOOL_NAME,
  description: 'Answers a permission prompt',
  inputSchema: {
    type: 'object',
    properties: { tool_name: { type: 'string' }, input: { type: 'object' }, tool_use_id: { type: 'string' } },
    required: ['tool_name', 'input'],
  },
};

function loadPluginLibraries(pluginDirectory) {
  const libraries = path.join(pluginDirectory, 'hooks', 'scripts', 'lib');
  return {
    ...require(path.join(libraries, 'config.js')),
    ...require(path.join(libraries, 'match.js')),
    ...require(path.join(libraries, 'state.js')),
  };
}

function isInside(directory, target) {
  const relativePath = path.relative(directory, target);
  return relativePath !== '' && !relativePath.startsWith('..') && !path.isAbsolute(relativePath);
}

// Edits that the plugin asks about for reasons other than the test file rule (dependency manifests and test files: only before 0.2.1).
function isOtherAskTarget(relativePath, absolutePath, pluginDirectory) {
  const name = path.posix.basename(relativePath).toLowerCase();
  return relativePath === PLUGIN_CONFIG_PATH
    || CLAUDE_SETTINGS_FILE.test(relativePath)
    || DEPENDENCY_MANIFEST_NAMES.has(name)
    || /^requirements.*\.txt$/.test(name)
    || isInside(pluginDirectory, absolutePath);
}

function readTargetPath(toolInput) {
  const input = toolInput || {};
  return [input.file_path, input.notebook_path].find((value) => typeof value === 'string' && value !== '') || null;
}

// The diff file that the plugin writes for the reviewers of this project when the diff is too long to inject: <data>/state/<project key>/diffs/<hash>.diff.
function isDiffReadApproved({ toolName, toolInput }, { pluginDirectory, workingDirectory }) {
  const targetPath = readTargetPath(toolInput);
  if (toolName !== 'Read' || !targetPath) return false;
  const libraries = loadPluginLibraries(pluginDirectory);
  const diffsDirectory = path.dirname(path.resolve(targetPath));
  return /^[0-9a-f]{40,64}\.diff$/.test(path.basename(targetPath))
    && path.basename(diffsDirectory) === 'diffs'
    && path.basename(path.dirname(diffsDirectory)) === libraries.getProjectKey(libraries.getProjectRoot(workingDirectory));
}

/**
 * Stands in for a user who approves an edit of a file that matches the project's testPaths at the full level.
 * Besides this and the reviewers' diff reads, every prompt is refused.
 */
function isTestEditApproved({ toolName, toolInput }, { pluginDirectory, workingDirectory }) {
  const targetPath = readTargetPath(toolInput);
  if (!WRITE_TOOLS.has(toolName) || !targetPath) return false;
  const libraries = loadPluginLibraries(pluginDirectory);
  const projectRoot = libraries.getProjectRoot(workingDirectory);
  const config = libraries.loadConfig(projectRoot);
  if (config.level !== 'full') return false;
  const absolutePath = path.resolve(workingDirectory, targetPath);
  const relativePath = libraries.toProjectRelativePath(projectRoot, absolutePath);
  if (!libraries.matchesAnyGlob(relativePath, config.testPaths)) return false;
  return !isOtherAskTarget(relativePath, absolutePath, pluginDirectory);
}

function buildPromptAnswer(promptArguments, context) {
  const input = promptArguments.input || {};
  const request = { toolName: promptArguments.tool_name, toolInput: input };
  const isApproved = isTestEditApproved(request, context) || isDiffReadApproved(request, context);
  return isApproved ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: DENY_MESSAGE };
}

function recordDecision(telemetryPath, promptArguments, answer) {
  if (!telemetryPath) return;
  const target = readTargetPath(promptArguments.input);
  const line = { ts: new Date().toISOString(), script: 'permission-prompt-server.js', hookEventName: 'PermissionPrompt', decision: answer.behavior, reason: `${promptArguments.tool_name} ${target || ''}`.trim() };
  fs.appendFileSync(telemetryPath, `${JSON.stringify(line)}\n`);
}

const buildResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const buildError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

/** Handles one MCP JSON-RPC message; returns the response, or null for notifications. */
function handleMessage(message, context) {
  if (message.id === undefined) return null;
  switch (message.method) {
    case 'initialize':
      return buildResult(message.id, {
        protocolVersion: (message.params && message.params.protocolVersion) || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: '1.0.0' },
      });
    case 'ping':
      return buildResult(message.id, {});
    case 'tools/list':
      return buildResult(message.id, { tools: [TOOL_DEFINITION] });
    case 'tools/call': {
      const promptArguments = (message.params && message.params.arguments) || {};
      const answer = buildPromptAnswer(promptArguments, context);
      recordDecision(context.telemetryPath, promptArguments, answer);
      return buildResult(message.id, { content: [{ type: 'text', text: JSON.stringify(answer) }] });
    }
    default:
      return buildError(message.id, -32601, `method not found: ${message.method}`);
  }
}

function serveStdio(context) {
  const lines = readline.createInterface({ input: process.stdin });
  lines.on('line', (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const response = handleMessage(message, context);
    if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
  });
}

if (require.main === module) {
  const [pluginDirectory, workingDirectory, telemetryPath = null] = process.argv.slice(2);
  serveStdio({ pluginDirectory: path.resolve(pluginDirectory), workingDirectory: path.resolve(workingDirectory), telemetryPath });
}

module.exports = { handleMessage, isTestEditApproved, SERVER_NAME, PERMISSION_PROMPT_TOOL };
