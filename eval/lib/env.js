'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const INHERITED_VARIABLES = [
  'SystemRoot',
  'windir',
  'ComSpec',
  'PATH',
  'PATHEXT',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
];

const DEFAULT_ALLOWED_TOOLS = [
  'Bash(node *)',
  'Bash(git status*)',
  'Bash(git diff*)',
  'Bash(git log*)',
  'Bash(git add*)',
  'Bash(git commit*)',
];

function resolveClaudeExecutable(env = process.env) {
  const extensions = (env.PATHEXT || '.EXE').split(';').filter((extension) => extension.toLowerCase() === '.exe');
  for (const directory of (env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const extension of extensions) {
      const candidate = path.join(directory, `claude${extension}`);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

// The login lives in the real config dir, so CLAUDE_CONFIG_DIR keeps pointing there while the
// home seen by child processes (os.homedir(), APPDATA, TEMP) is private to the run.
function buildRunEnv({ runDirectory, claudeConfigDirectory, telemetryPath = null, baseEnv = process.env }) {
  const home = path.join(runDirectory, 'home');
  const temporary = path.join(runDirectory, 'tmp');
  const env = {};
  for (const name of INHERITED_VARIABLES) {
    if (baseEnv[name] !== undefined) env[name] = baseEnv[name];
  }
  Object.assign(env, {
    CLAUDE_CONFIG_DIR: claudeConfigDirectory || path.join(os.homedir(), '.claude'),
    USERPROFILE: home,
    HOME: home,
    APPDATA: path.join(home, 'AppData', 'Roaming'),
    LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
    TEMP: temporary,
    TMP: temporary,
    DISABLE_AUTOUPDATER: '1',
    // Wait for background subagents without a limit: the timeout of the run is the only one.
    CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '0',
  });
  if (telemetryPath) env.CIMOSA_EVAL_TELEMETRY = telemetryPath;
  return env;
}

function buildClaudeArgs({
  pluginDirectory = null,
  mcpConfigPath,
  model,
  maxTurns,
  permissionPromptTool = null,
  allowedTools = DEFAULT_ALLOWED_TOOLS,
}) {
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--setting-sources', 'project,local',
    '--strict-mcp-config',
    '--mcp-config', mcpConfigPath,
    '--permission-mode', 'acceptEdits',
    '--allowedTools', ...allowedTools,
    '--model', model,
    '--max-turns', String(maxTurns),
  ];
  if (permissionPromptTool) args.push('--permission-prompt-tool', permissionPromptTool);
  if (pluginDirectory) args.push('--plugin-dir', pluginDirectory);
  return args;
}

module.exports = { buildRunEnv, buildClaudeArgs, resolveClaudeExecutable, DEFAULT_ALLOWED_TOOLS };
