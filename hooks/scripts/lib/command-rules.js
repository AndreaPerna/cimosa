'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { isSensitivePath } = require('./match');

const MAX_SHELL_NESTING = 2;
const MAX_COMMIT_MESSAGE_FILE_BYTES = 1024 * 1024;
const WRAPPER_COMMANDS = new Set(['sudo', 'command', 'builtin', 'time', 'nohup', 'env', 'exec', 'npx', 'pnpx', 'bunx']);
const SHELL_COMMANDS = new Set(['bash', 'sh', 'zsh', 'powershell', 'pwsh', 'cmd']);
const INLINE_SCRIPT_FLAGS = /^(-c|-lc|-command|-encodedcommand|\/c)$/i;
const POWERSHELL_DELETE_COMMANDS = new Set(['remove-item', 'ri']);
const CMD_DELETE_COMMANDS = new Set(['rd', 'rmdir', 'del', 'erase']);
const FILE_READER_COMMANDS = new Set([
  'cat', 'type', 'head', 'tail', 'less', 'more', 'get-content', 'gc', 'bat', 'nl', 'base64', 'xxd', 'strings', 'cp', 'copy',
]);
const BROAD_DELETE_TARGETS = new Set(['', '~', '.', '..', '*', '/*', './*', '../*', '~/*', '$home', '${home}', '$home/*', '$env:userprofile', '%userprofile%']);
const PUBLISH_COMMANDS = [
  ['npm', ['publish']], ['pnpm', ['publish']], ['yarn', ['publish']], ['yarn', ['npm', 'publish']], ['bun', ['publish']],
  ['cargo', ['publish']], ['gem', ['push']], ['twine', ['upload']], ['docker', ['push']], ['dotnet', ['nuget', 'push']],
  ['firebase', ['deploy']], ['fly', ['deploy']], ['flyctl', ['deploy']], ['serverless', ['deploy']], ['sls', ['deploy']],
  ['prisma', ['migrate', 'deploy']],
];
const PRODUCTION_FLAG_DEPLOYERS = new Set(['vercel', 'netlify']);
const PRODUCTION_ENVIRONMENT_ASSIGNMENT = /^(RAILS_ENV|NODE_ENV|APP_ENV|ENVIRONMENT|FLASK_ENV|DJANGO_ENV)=(production|prod)$/i;
const INSTALL_SUBCOMMANDS = {
  npm: ['install', 'i', 'add'], pnpm: ['add', 'install', 'i'], yarn: ['add'], bun: ['add', 'install', 'i'],
  pip: ['install'], pip3: ['install'], uv: ['add'], poetry: ['add'], cargo: ['add'], go: ['get'], composer: ['require'],
};
const PYTHON_COMMANDS = new Set(['python', 'python3', 'py']);
const INSTALL_FLAGS_WITH_VALUE = new Set(['-r', '-e', '-c', '--requirement', '--editable', '--constraint', '--prefix', '--registry', '--cwd']);
const AI_ATTRIBUTION_PATTERNS = [
  /co-authored-by\s*:/i,
  /noreply@anthropic\.com/i,
  /generated\s+(?:with|by)\s+.{0,20}(?:claude|chatgpt|copilot|gemini|cursor|codex|aider)/i,
  /claude\.(?:com|ai)\/(?:claude-)?code/i,
];

// Splits a command line into segments (on ; & | newline and parentheses) of quote-aware tokens.
function tokenizeCommand(command) {
  const segments = [];
  let tokens = [];
  let current = '';
  let hasToken = false;
  let quote = null;
  const endToken = () => {
    if (hasToken) tokens.push(current);
    current = '';
    hasToken = false;
  };
  const endSegment = () => {
    endToken();
    if (tokens.length > 0) segments.push(tokens);
    tokens = [];
  };
  for (const character of command) {
    if (quote) {
      if (character === quote) quote = null;
      else current += character;
    } else if (character === '"' || character === "'") {
      quote = character;
      hasToken = true;
    } else if (';&|\n\r()`'.includes(character)) {
      endSegment();
    } else if (/\s/.test(character)) {
      endToken();
    } else {
      current += character;
      hasToken = true;
    }
  }
  endSegment();
  return segments;
}

function getBinaryName(token) {
  const lastSegment = token.replace(/\\/g, '/').split('/').pop().toLowerCase();
  return lastSegment.replace(/\.(exe|cmd|bat|ps1)$/, '');
}

function stripWrappers(tokens) {
  let index = 0;
  while (index < tokens.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index]) || WRAPPER_COMMANDS.has(getBinaryName(tokens[index])))) {
    index += 1;
  }
  return tokens.slice(index);
}

const isFlag = (token) => token.startsWith('-');
const hasShortFlag = (args, letter) => args.some((arg) => /^-[A-Za-z]+$/.test(arg) && arg.includes(letter));
const hasLongFlag = (args, name) => args.some((arg) => arg === name || arg.startsWith(`${name}=`));
// Matches -r, -rf, -fR, --recursive and PowerShell -Recurse, but not -Force (flag clusters have at most 4 letters).
const hasRecursiveFlag = (args) =>
  hasLongFlag(args, '--recursive') || args.some((arg) => /^-recurse$/i.test(arg) || /^-[a-zA-Z]{1,4}$/.test(arg) && /[rR]/.test(arg));

function isBroadDeleteTarget(target) {
  const normalized = target.replace(/\\/g, '/').toLowerCase().replace(/\/+$/, '');
  return BROAD_DELETE_TARGETS.has(normalized) || /^[a-z]:(\/\*)?$/.test(normalized);
}

function findBroadDeleteReason(binary, args) {
  const deletesRecursively =
    ((binary === 'rm' || POWERSHELL_DELETE_COMMANDS.has(binary)) && hasRecursiveFlag(args)) ||
    (CMD_DELETE_COMMANDS.has(binary) && args.some((arg) => arg.toLowerCase() === '/s'));
  if (!deletesRecursively) return null;
  const targets = args.filter((arg) => !isFlag(arg) && arg.toLowerCase() !== '/s' && arg.toLowerCase() !== '/q');
  return targets.some(isBroadDeleteTarget) ? 'Recursive deletion of a root, home or working directory is blocked.' : null;
}

function getGitSubcommand(args) {
  let index = 0;
  while (index < args.length && isFlag(args[index])) index += args[index] === '-C' || args[index] === '-c' ? 2 : 1;
  return { name: args[index], rest: args.slice(index + 1) };
}

function isForcePush(rest) {
  return hasLongFlag(rest, '--force') || hasLongFlag(rest, '--force-with-lease') || hasLongFlag(rest, '--force-if-includes') || hasShortFlag(rest, 'f');
}

function isRemoteBranchDeletion(rest) {
  return hasLongFlag(rest, '--delete') || hasShortFlag(rest, 'd') || rest.some((arg) => /^:[^\s:]/.test(arg));
}

function isForceRefspec(rest) {
  return rest.some((arg) => /^\+\S/.test(arg));
}

function findDestructiveGitReason(args) {
  const { name, rest } = getGitSubcommand(args);
  if (name === 'push' && (isForcePush(rest) || isForceRefspec(rest))) return 'git push --force (and force-with-lease) is blocked.';
  if (name === 'push' && isRemoteBranchDeletion(rest)) return 'Deleting remote branches with git push is blocked.';
  if (name === 'reset' && rest.includes('--hard')) return 'git reset --hard is blocked.';
  if (name === 'clean' && (hasShortFlag(rest, 'f') || hasLongFlag(rest, '--force')) && !hasShortFlag(rest, 'n') && !hasLongFlag(rest, '--dry-run')) {
    return 'git clean with force is blocked.';
  }
  const isBranchDeletion = hasShortFlag(rest, 'D') || (hasLongFlag(rest, '--delete') && (hasLongFlag(rest, '--force') || hasShortFlag(rest, 'f')));
  if (name === 'branch' && isBranchDeletion) return 'Force-deleting branches is blocked.';
  return null;
}

function getPositionalArgs(args) {
  return args.filter((arg) => !isFlag(arg));
}

function startsWithWords(words, prefix) {
  return prefix.every((word, index) => words[index] === word);
}

function findPublishReason(binary, args, rawTokens) {
  if (hasLongFlag(args, '--dry-run')) return null;
  const positional = getPositionalArgs(args);
  const isPublishCommand = PUBLISH_COMMANDS.some(([name, words]) => name === binary && startsWithWords(positional, words));
  const isProductionDeploy = PRODUCTION_FLAG_DEPLOYERS.has(binary) && (hasLongFlag(args, '--prod') || hasLongFlag(args, '--production'));
  const isProductionMigration =
    rawTokens.some((token) => PRODUCTION_ENVIRONMENT_ASSIGNMENT.test(token)) && args.some((arg) => /migrate/i.test(arg));
  return isPublishCommand || isProductionDeploy || isProductionMigration ? 'Publish, deploy and production migration commands are blocked.' : null;
}

function findSensitiveReadReason(binary, args) {
  if (!FILE_READER_COMMANDS.has(binary)) return null;
  return args.some((arg) => !isFlag(arg) && isSensitivePath(arg)) ? 'Reading sensitive files (.env, keys, credentials, .git) is blocked.' : null;
}

function extractInlineScript(args) {
  const flagIndex = args.findIndex((arg) => INLINE_SCRIPT_FLAGS.test(arg));
  return flagIndex === -1 ? '' : args.slice(flagIndex + 1).join(' ');
}

function findSegmentDenyReason(rawTokens, nesting) {
  const tokens = stripWrappers(rawTokens);
  if (tokens.length === 0) return null;
  const binary = getBinaryName(tokens[0]);
  const args = tokens.slice(1);
  if (SHELL_COMMANDS.has(binary)) return nesting < MAX_SHELL_NESTING ? findDenyReason(extractInlineScript(args), nesting + 1) : null;
  return (
    findBroadDeleteReason(binary, args) ||
    (binary === 'git' ? findDestructiveGitReason(args) : null) ||
    findPublishReason(binary, args, rawTokens) ||
    findSensitiveReadReason(binary, args)
  );
}

// R18, R19 (shell side, best effort) and R20: independent of the configured level.
function findDenyReason(command, nesting = 0) {
  for (const segment of tokenizeCommand(command)) {
    const reason = findSegmentDenyReason(segment, nesting);
    if (reason) return reason;
  }
  return null;
}

function isGitCommit(tokens) {
  return getBinaryName(tokens[0]) === 'git' && getGitSubcommand(tokens.slice(1)).name === 'commit';
}

function findCommitMessageFile(tokens) {
  const index = tokens.findIndex((token) => token === '-F' || token === '--file');
  if (index !== -1) return tokens[index + 1];
  const joined = tokens.find((token) => token.startsWith('--file=') || (token.startsWith('-F') && token.length > 2));
  return joined ? joined.replace(/^--file=|^-F/, '') : undefined;
}

function readCommitMessageFile(file, workingDirectory) {
  if (!file || file === '-') return '';
  try {
    const absolute = path.resolve(workingDirectory, file);
    if (fs.statSync(absolute).size > MAX_COMMIT_MESSAGE_FILE_BYTES) return '';
    return fs.readFileSync(absolute, 'utf8');
  } catch {
    return '';
  }
}

// R21: the whole command text is searched, so -m, heredocs and nested shells are all covered.
function findAiAttributionReason(command, workingDirectory) {
  const commits = tokenizeCommand(command).map(stripWrappers).filter((tokens) => tokens.length > 0 && isGitCommit(tokens));
  const mentionsCommit = commits.length > 0 || /\bgit\b[^\n]*\bcommit\b/.test(command);
  if (!mentionsCommit) return null;
  const texts = [command, ...commits.map((tokens) => readCommitMessageFile(findCommitMessageFile(tokens), workingDirectory))];
  const hasAttribution = texts.some(hasAiAttribution);
  return hasAttribution ? 'Commit messages must not contain Co-Authored-By trailers or AI attribution.' : null;
}

function normalizeInstall(binary, args) {
  if (PYTHON_COMMANDS.has(binary) && args[0] === '-m') return { binary: args[1], args: args.slice(2) };
  if (binary === 'uv' && args[0] === 'pip') return { binary: 'pip', args: args.slice(1) };
  return { binary, args };
}

function listInstallPackages(args) {
  const packages = [];
  for (let index = 0; index < args.length; index += 1) {
    if (INSTALL_FLAGS_WITH_VALUE.has(args[index])) index += 1;
    else if (!isFlag(args[index])) packages.push(args[index]);
  }
  return packages.filter((name) => name !== '.');
}

function isDotnetPackageAdd(binary, args) {
  return binary === 'dotnet' && args[0] === 'add' && args.includes('package');
}

function isPackageInstall(binary, args) {
  if (isDotnetPackageAdd(binary, args)) return true;
  const subcommands = INSTALL_SUBCOMMANDS[binary];
  const subcommandIndex = args.findIndex((arg) => !isFlag(arg));
  if (!subcommands || subcommandIndex === -1 || !subcommands.includes(args[subcommandIndex])) return false;
  return listInstallPackages(args.slice(subcommandIndex + 1)).length > 0;
}

// R10 (shell side): installing a named package adds a dependency; a bare install does not.
function findDependencyInstallReason(command, nesting = 0) {
  for (const rawTokens of tokenizeCommand(command)) {
    const tokens = stripWrappers(rawTokens);
    if (tokens.length === 0) continue;
    const binary = getBinaryName(tokens[0]);
    if (SHELL_COMMANDS.has(binary)) {
      const nested = nesting < MAX_SHELL_NESTING ? findDependencyInstallReason(extractInlineScript(tokens.slice(1)), nesting + 1) : null;
      if (nested) return nested;
      continue;
    }
    const install = normalizeInstall(binary, tokens.slice(1));
    if (isPackageInstall(install.binary, install.args)) return 'This command adds a new dependency. Confirm before installing.';
  }
  return null;
}

function hasAiAttribution(text) {
  return AI_ATTRIBUTION_PATTERNS.some((pattern) => pattern.test(text));
}

module.exports = { tokenizeCommand, hasAiAttribution, findDenyReason, findAiAttributionReason, findDependencyInstallReason };
