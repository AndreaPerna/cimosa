'use strict';
const { runSecurityHook, buildPreToolUseDeny } = require('./lib/io');
const { homeDirOf, normalizePath } = require('./lib/match');
const { findDenyReason, findAiAttributionReason } = require('./lib/command-rules');

const PLUGIN_DATA_REFERENCE = /plugins[\\/]+data|CLAUDE_PLUGIN_DATA/i;
const PLUGIN_DATA_DENY_REASON = 'Commands that reference the plugin data directory are blocked: plugin state must not be touched from the shell.';

function referencesPluginData(command, env) {
  if (PLUGIN_DATA_REFERENCE.test(command)) return true;
  const dataDirectory = env.CLAUDE_PLUGIN_DATA;
  return Boolean(dataDirectory) && normalizePath(command).toLowerCase().includes(normalizePath(dataDirectory).toLowerCase());
}

function run(input, { cwd, env, projectRoot }) {
  const command = input.tool_input && input.tool_input.command;
  if (typeof command !== 'string' || command.trim() === '') return null;
  const workingDirectory = input.cwd || cwd;
  const isPowerShell = input.tool_name === 'PowerShell';
  const denyReason = findDenyReason(command, { isPowerShell, workingDirectory, homeDirectory: homeDirOf(env), isCoordinator: typeof input.agent_type !== 'string', projectRoot }) || findAiAttributionReason(command, workingDirectory, isPowerShell);
  if (denyReason) return buildPreToolUseDeny(denyReason);
  return referencesPluginData(command, env) ? buildPreToolUseDeny(PLUGIN_DATA_DENY_REASON) : null;
}

module.exports = { run };
if (require.main === module) runSecurityHook((input) => run(input, { cwd: process.cwd(), env: process.env }));
