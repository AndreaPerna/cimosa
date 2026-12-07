'use strict';
const { runSecurityHook, buildPreToolUseDeny } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const { getProjectRoot } = require('./lib/state');
const { normalizePath } = require('./lib/match');
const { findDenyReason, findAiAttributionReason } = require('./lib/command-rules');

const PLUGIN_DATA_REFERENCE = /plugins[\\/]+data|CLAUDE_PLUGIN_DATA/i;
const PLUGIN_DATA_DENY_REASON = 'Commands that reference the plugin data directory are blocked: plugin state must not be touched from the shell.';

function referencesPluginData(command) {
  if (PLUGIN_DATA_REFERENCE.test(command)) return true;
  const dataDirectory = process.env.CLAUDE_PLUGIN_DATA;
  return Boolean(dataDirectory) && normalizePath(command).toLowerCase().includes(normalizePath(dataDirectory).toLowerCase());
}

function isFullLevel(workingDirectory) {
  return loadConfig(getProjectRoot(workingDirectory)).level === 'full';
}

function decideBashCommand(input) {
  const command = input.tool_input && input.tool_input.command;
  if (typeof command !== 'string' || command.trim() === '') return null;
  const workingDirectory = input.cwd || process.cwd();
  const isPowerShell = input.tool_name === 'PowerShell';
  const denyReason = findDenyReason(command, { isPowerShell }) || findAiAttributionReason(command, workingDirectory, isPowerShell);
  if (denyReason) return buildPreToolUseDeny(denyReason);
  return referencesPluginData(command) && isFullLevel(workingDirectory) ? buildPreToolUseDeny(PLUGIN_DATA_DENY_REASON) : null;
}

runSecurityHook(decideBashCommand);
