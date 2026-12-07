'use strict';
const { runSecurityHook, buildPreToolUseDeny } = require('./lib/io');
const { hasAiAttribution } = require('./lib/command-rules');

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

function decideMcpCall(input) {
  const toolName = input.tool_name;
  if (typeof toolName !== 'string' || !toolName.startsWith(GITHUB_SERVER_PREFIX)) return null;
  const denyReason = findGithubDenyReason(toolName, input.tool_input);
  return denyReason ? buildPreToolUseDeny(denyReason) : null;
}

runSecurityHook(decideMcpCall);
