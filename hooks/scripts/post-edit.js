'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { runHookAsync, buildPostToolUseFeedback, buildAdditionalContext } = require('./lib/io');
const { loadConfig } = require('./lib/config');
const { runCommand, tailLines } = require('./lib/command-runner');
const { getProjectRoot, resolveStateDir, writeFileAtomic } = require('./lib/state');
const { isSensitivePath } = require('./lib/match');

const FORMAT_DEADLINE_MS = 50000;
const OUTPUT_TAIL_LINES = 30;
const MISSING_FORMAT_WARNING = 'commands.format is not configured: files are not formatted after edits.';

function quoteIfNeeded(filePath) {
  return /\s/.test(filePath) ? `"${filePath}"` : filePath;
}

const buildFormatCommand = (template, filePath) => template.split('{file}').join(quoteIfNeeded(filePath));

// The warning is shown once per project; without state it cannot be once, so it is not shown.
function claimMissingFormatWarning(projectRoot) {
  const { dir: stateDir } = resolveStateDir(projectRoot);
  if (!stateDir) return false;
  const markerFile = path.join(stateDir, 'format-warning-shown');
  if (fs.existsSync(markerFile)) return false;
  writeFileAtomic(markerFile, '');
  return true;
}

async function formatEditedFile(filePath, projectRoot, formatTemplate) {
  const command = buildFormatCommand(formatTemplate, filePath);
  const result = await runCommand(command, { cwd: projectRoot, deadlineAt: Date.now() + FORMAT_DEADLINE_MS });
  if (result.timedOut) return buildPostToolUseFeedback(`The formatter timed out: ${command}`);
  if (result.status === 0) return null;
  return buildPostToolUseFeedback(`The formatter failed (${command}):\n${tailLines(result.output, OUTPUT_TAIL_LINES)}`);
}

async function handlePostEdit(input) {
  const filePath = input.tool_input?.file_path;
  if (typeof filePath !== 'string' || filePath === '' || isSensitivePath(filePath)) return null;
  const projectRoot = getProjectRoot(input.cwd || process.cwd());
  const config = loadConfig(projectRoot);
  if (config.level !== 'full') return null;
  if (!config.commands.format) {
    return claimMissingFormatWarning(projectRoot) ? buildAdditionalContext('PostToolUse', MISSING_FORMAT_WARNING) : null;
  }
  return formatEditedFile(filePath, projectRoot, config.commands.format);
}

runHookAsync(handlePostEdit);
