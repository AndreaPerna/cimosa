'use strict';
const { runHook, buildPreToolUseDeny, buildPreToolUseAsk } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const { getProjectRoot } = require('./lib/state');
const { hasAiAttribution } = require('./lib/command-rules');

const ALLOWLISTED_SERVER_PREFIX = /^mcp__plugin_string_(github|context7|playwright)__/;
const GITHUB_SERVER_PREFIX = 'mcp__plugin_string_github__';
const MAX_INPUT_DEPTH = 20;

function isDestructiveGithubToolName(toolName) {
  const bareName = toolName.slice(GITHUB_SERVER_PREFIX.length);
  return /^delete_/i.test(bareName) || /force/i.test(bareName);
}

function listNestedEntries(value, depth = 0) {
  if (depth > MAX_INPUT_DEPTH || value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => [[key, child], ...listNestedEntries(child, depth + 1)]);
}

function hasForceFlagSet(toolInput) {
  return listNestedEntries(toolInput).some(([key, value]) => /force/i.test(key) && (value === true || value === 'true'));
}

function hasAiAttributionInMessage(toolInput) {
  return listNestedEntries(toolInput).some(([key, value]) => key === 'message' && typeof value === 'string' && hasAiAttribution(value));
}

function findGithubDenyReason(toolName, toolInput) {
  if (isDestructiveGithubToolName(toolName)) return 'Destructive GitHub MCP operations (delete, force) are blocked.';
  if (hasForceFlagSet(toolInput)) return 'GitHub MCP calls with force enabled are blocked.';
  if (hasAiAttributionInMessage(toolInput)) return 'Commit messages must not contain Co-Authored-By trailers or AI attribution.';
  return null;
}

function isFullLevel(workingDirectory) {
  return loadConfig(getProjectRoot(workingDirectory)).level === 'full';
}

function decideMcpCall(input) {
  const toolName = input.tool_name;
  if (typeof toolName !== 'string' || !toolName.startsWith('mcp__')) return null;
  if (toolName.startsWith(GITHUB_SERVER_PREFIX)) {
    const denyReason = findGithubDenyReason(toolName, input.tool_input);
    return denyReason ? buildPreToolUseDeny(denyReason) : null;
  }
  if (ALLOWLISTED_SERVER_PREFIX.test(toolName)) return null;
  if (!isFullLevel(input.cwd || process.cwd())) return null;
  return buildPreToolUseAsk('This MCP server is not part of the plugin allowlist (github, context7, playwright). Confirm before using it.');
}

runHook(decideMcpCall);
