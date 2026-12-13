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

const isWindows = process.platform === 'win32';

// The quote left open at the end of the text, or '' when there is none. cmd knows only double quotes.
function findOpenQuote(text) {
  let openQuote = '';
  for (const character of text) {
    if (character === openQuote) openQuote = '';
    else if (!openQuote && (character === '"' || (character === "'" && !isWindows))) openQuote = character;
  }
  return openQuote;
}

// The path always ends up between double quotes, where the shell takes it as one literal argument.
function buildFormatCommand(template, filePath) {
  const literalPath = isWindows ? filePath : filePath.replace(/[\\"$`]/g, '\\$&');
  const [firstPart, ...parts] = template.split('{file}');
  let templateBefore = firstPart;
  let command = firstPart;
  for (const part of parts) {
    const openQuote = findOpenQuote(templateBefore);
    command += { '"': literalPath, "'": `'"${literalPath}"'`, '': `"${literalPath}"` }[openQuote] + part;
    templateBefore += part;
  }
  return command;
}

// The warning is shown once per project; without state it cannot be once, so it is not shown.
function claimMissingFormatWarning(projectRoot, env) {
  const { dir: stateDir } = resolveStateDir(projectRoot, env);
  if (!stateDir) return false;
  const markerFile = path.join(stateDir, 'format-warning-shown');
  if (fs.existsSync(markerFile)) return false;
  writeFileAtomic(markerFile, '');
  return true;
}

// execute is a parameter so the tests can report results without spawning.
async function formatEditedFile(filePath, projectRoot, formatTemplate, execute) {
  // cmd expands %NAME% even between quotes, and a quote cannot be escaped.
  if (isWindows && /[%"\r\n]/.test(filePath)) return buildAdditionalContext('PostToolUse', `The file was not formatted: its name cannot be passed safely to the formatter (${filePath}).`);
  const command = buildFormatCommand(formatTemplate, filePath);
  const result = await execute(command, { cwd: projectRoot, deadlineAt: Date.now() + FORMAT_DEADLINE_MS });
  if (result.timedOut) return buildPostToolUseFeedback(`The formatter timed out: ${command}`);
  if (result.status === 0) return null;
  return buildPostToolUseFeedback(`The formatter failed (${command}):\n${tailLines(result.output, OUTPUT_TAIL_LINES)}`);
}

// context.projectRoot and context.execute let in-process tests skip the git lookup and the spawn.
async function run(input, { cwd, env, projectRoot: knownRoot, execute = runCommand }) {
  const filePath = input.tool_input?.file_path;
  if (typeof filePath !== 'string' || filePath === '' || isSensitivePath(filePath)) return null;
  const projectRoot = knownRoot || getProjectRoot(input.cwd || cwd);
  const config = loadConfig(projectRoot);
  if (config.level !== 'full') return null;
  if (!config.commands.format) {
    return claimMissingFormatWarning(projectRoot, env) ? buildAdditionalContext('PostToolUse', MISSING_FORMAT_WARNING) : null;
  }
  return formatEditedFile(filePath, projectRoot, config.commands.format, execute);
}

module.exports = { run };
if (require.main === module) runHookAsync((input) => run(input, { cwd: process.cwd(), env: process.env }));
