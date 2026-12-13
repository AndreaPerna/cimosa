'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isSensitivePath } = require('./match');
const { tokenizeBash } = require('./bash-tokenizer');
const { loadConfig } = require('./config');
const { getProjectRoot } = require('./state');
const { isReviewExempt } = require('./review-exemption');

const MAX_SHELL_NESTING = 2;
const MAX_COMMIT_MESSAGE_FILE_BYTES = 1024 * 1024;
// Commands that run the command in their arguments, with the options of theirs that take a separate value.
const WRAPPER_VALUE_OPTIONS = {
  sudo: ['-u', '-g', '-h', '-p', '-C', '-D', '-R', '-r', '-t', '-T', '-U', '--user', '--group', '--host', '--prompt', '--chdir'],
  env: ['-u', '--unset', '-C', '--chdir'],
  exec: ['-a'],
  npx: ['-p', '--package'], pnpx: ['-p', '--package'], bunx: ['-p', '--package'],
  timeout: ['-s', '--signal', '-k', '--kill-after'],
  nice: ['-n', '--adjustment'],
  xargs: ['-I', '-n', '-P', '-L', '-d', '-s', '-E', '-a'],
  command: [], builtin: [], time: [], nohup: [],
};
const BASH_KEYWORDS = new Set(['if', 'then', 'elif', 'else', 'while', 'until', 'do', '!', '{']);
const SHELL_COMMANDS = new Set(['bash', 'sh', 'zsh', 'powershell', 'pwsh', 'cmd']);
const POWERSHELL_COMMANDS = new Set(['powershell', 'pwsh']);
const POSIX_SHELL_COMMANDS = new Set(['bash', 'sh', 'zsh']);
const POSIX_INLINE_SCRIPT_FLAGS = /^-[a-z]*c[a-z]*$/i;
const INLINE_SCRIPT_FLAGS = /^(-c|-comm?a?n?d?|-encodedcommand|\/{1,2}c)$/i;
const POWERSHELL_DELETE_COMMANDS = new Set(['remove-item', 'ri']);
const CMD_DELETE_COMMANDS = new Set(['rd', 'rmdir', 'del', 'erase']);
const POWERSHELL_LIST_COMMANDS = new Set(['get-childitem', 'gci', 'dir', 'ls', 'get-item', 'gi']);
const POWERSHELL_SEARCH_COMMANDS = new Set(['select-string', 'sls']);
const POWERSHELL_COPY_COMMANDS = new Set(['copy-item', 'cpi']);
// Parameters that take a value; every other -Name is read as a switch.
const POWERSHELL_VALUE_PARAMETERS = ['path', 'literalpath', 'filter', 'include', 'exclude', 'pattern', 'encoding', 'context', 'erroraction', 'ea', 'depth', 'attributes'];
const POWERSHELL_RECURSE_PARAMETER = /^-r(?:e(?:c(?:u(?:r(?:se?)?)?)?)?)?(?::\$?true)?$/i;
const DOTNET_FILE_READ = /\[(?:system\.)?io\.(?:file\]::(?:read|open|copy)|streamreader\]::new)/i;
const FILE_READER_COMMANDS = new Set([
  'cat', 'type', 'head', 'tail', 'less', 'more', 'get-content', 'gc', 'bat', 'nl', 'base64', 'xxd', 'strings', 'cp', 'copy',
]);
const BROAD_DELETE_TARGETS = new Set(['', '~', '.', '..', '*', '/*', './*', '../*', '~/*', '$home', '${home}', '$home/*', '$env:userprofile', '%userprofile%', '$(pwd)', '$(pwd)/*', '`pwd`']);
const POWERSHELL_BROAD_DELETE_TARGET = /^\$(?:pwd(?:\.path)?|env:userprofile|env:systemdrive)(?:\/\*)?$/;
const PUBLISH_COMMANDS = [
  ['npm', ['publish']], ['pnpm', ['publish']], ['yarn', ['publish']], ['yarn', ['npm', 'publish']], ['bun', ['publish']],
  ['cargo', ['publish']], ['gem', ['push']], ['twine', ['upload']], ['docker', ['push']], ['dotnet', ['nuget', 'push']],
  ['firebase', ['deploy']], ['fly', ['deploy']], ['flyctl', ['deploy']], ['serverless', ['deploy']], ['sls', ['deploy']],
  ['prisma', ['migrate', 'deploy']],
];
// Options that take a separate value and can come before the subcommand of a tool above.
const PUBLISH_VALUE_OPTIONS = new Set([
  '--filter', '-F', '--workspace', '-w', '--prefix', '--dir', '-C', '--cwd', '--registry', '--userconfig', '--tag', '--otp', '--context', '-c', '--config', '-H', '--host',
  '-l', '--log-level', '--color', '-Z', '--project', '-P', '--token', '-a', '--app', '--schema', '--stage', '-s', '--region',
]);
const PRODUCTION_FLAG_DEPLOYERS = new Set(['vercel', 'netlify']);
const PRODUCTION_ENVIRONMENT_ASSIGNMENT = /^(RAILS_ENV|NODE_ENV|APP_ENV|ENVIRONMENT|FLASK_ENV|DJANGO_ENV)=(production|prod)$/i;
const POWERSHELL_PRODUCTION_ASSIGNMENT = /\$env:(RAILS_ENV|NODE_ENV|APP_ENV|ENVIRONMENT|FLASK_ENV|DJANGO_ENV)\s*=\s*['"]?(production|prod)\b/i;
const AI_ATTRIBUTION_PATTERNS = [
  /co-authored-by\s*:/i,
  /noreply@anthropic\.com/i,
  /generated\s+(?:with|by)\s+.{0,20}(?:claude|chatgpt|copilot|gemini|cursor|codex|aider)/i,
  /claude\.(?:com|ai)\/(?:claude-)?code/i,
];

// Rewrites the PowerShell syntax the tokenizer does not know: a here-string becomes one quoted token, ${x} becomes $x,
// block comments and redirections to a stream or $null are dropped, a comma list (also across lines) becomes one token.
function normalizePowerShell(command) {
  return command
    .replace(/\r\n/g, '\n')
    .replace(/@(['"])[ \t]*\n([\s\S]*?)^\1@/gm, (match, quote, body) => `"${body.replace(/["`]/g, ' ')}"`)
    .replace(/\$\{([\w:]+)\}/g, (match, name) => `$${name}`)
    .replace(/<#[\s\S]*?#>/g, ' ')
    .replace(/[ \t][\d*]?>>?[ \t]*(?:&\d|\$null\b)/gi, ' ')
    .replace(/(?<=^[^#\n]*),[ \t]*\n\s*/gm, ',')
    .replace(/[ \t]*,[ \t]*/g, ',');
}

// Splits a command line into segments (on ; & | newline and parentheses) of quote-aware tokens.
// In PowerShell braces also split, and the backtick is the escape and line continuation character.
function splitSegments(command, isPowerShell) {
  const separators = isPowerShell ? ';&|\n\r(){}' : ';&|\n\r()`';
  const segments = [];
  let tokens = [];
  let current = '';
  let hasToken = false;
  let quote = null;
  let isEscaped = false;
  let isComment = false;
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
  for (const character of isPowerShell ? normalizePowerShell(command) : command) {
    if (isComment && character !== '\n') continue;
    isComment = false;
    if (isEscaped) {
      isEscaped = false;
      if (character === '\n' && !quote) {
        endToken();
      } else {
        current += character;
        hasToken = true;
      }
    } else if (isPowerShell && character === '`' && quote !== "'") {
      isEscaped = true;
    } else if (quote) {
      if (character === quote) quote = null;
      else current += character;
    } else if (character === '"' || character === "'") {
      quote = character;
      hasToken = true;
    } else if (isPowerShell && character === '#' && !hasToken) {
      isComment = true;
    } else if (separators.includes(character)) {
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

// Text with an unclosed quote is also split the simple way, so a quote Bash would reject hides nothing.
function tokenizeCommand(command, isPowerShell = false, isCmd = false) {
  if (isPowerShell || isCmd) return splitSegments(command, isPowerShell);
  const { segments, isComplete } = tokenizeBash(command, runsStdinAsScript);
  return isComplete ? segments : [...segments, ...splitSegments(command, false)];
}

function runsStdinAsScript(tokens) {
  const [command] = stripWrappers(tokens, false);
  return command !== undefined && (SHELL_COMMANDS.has(getBinaryName(command)) || getBinaryName(command) === 'ssh');
}

function getBinaryName(token) {
  const lastSegment = token.replace(/\\/g, '/').split('/').pop().toLowerCase();
  return lastSegment.replace(/\.(exe|cmd|bat|ps1)$/, '');
}

// Drops "$x =", "$x in" (foreach), return and the dot operator, which can precede a PowerShell command.
function stripPowerShellPrefix(tokens) {
  if (tokens[0] === '.' || tokens[0].toLowerCase() === 'return') return tokens.slice(1);
  if (!/^[$[]/.test(tokens[0])) return tokens;
  if (tokens[1] === 'in') return tokens.slice(2);
  const index = tokens.slice(0, 3).findIndex((token) => token.includes('='));
  if (index === -1) return tokens;
  const assigned = tokens[index].slice(tokens[index].indexOf('=') + 1);
  return assigned ? [assigned, ...tokens.slice(index + 1)] : tokens.slice(index + 1);
}

function stripWrappers(rawTokens, isPowerShell) {
  const tokens = isPowerShell ? stripPowerShellPrefix(rawTokens) : rawTokens;
  let index = 0;
  while (index < tokens.length) {
    const name = getBinaryName(tokens[index]);
    if (Object.hasOwn(WRAPPER_VALUE_OPTIONS, name)) index = skipWrapper(tokens, index, name);
    else if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index]) || (!isPowerShell && BASH_KEYWORDS.has(tokens[index]))) index += 1;
    else break;
  }
  return tokens.slice(index);
}

// The index after a wrapper and its options; timeout also has a duration before the command.
function skipWrapper(tokens, wrapperIndex, name) {
  let index = wrapperIndex + 1;
  while (index < tokens.length && isFlag(tokens[index])) index += WRAPPER_VALUE_OPTIONS[name].includes(tokens[index]) ? 2 : 1;
  return name === 'timeout' ? index + 1 : index;
}

const isFlag = (token) => token.startsWith('-');
const hasShortFlag = (args, letter) => args.some((arg) => /^-[A-Za-z]+$/.test(arg) && arg.includes(letter));
const hasLongFlag = (args, name) => args.some((arg) => arg === name || arg.startsWith(`${name}=`));
// Matches -r, -rf, -fR, --recursive and PowerShell -Recurse (also abbreviated), but not -Force (flag clusters have at most 4 letters).
const hasRecursiveFlag = (args) =>
  hasLongFlag(args, '--recursive') || args.some((arg) => POWERSHELL_RECURSE_PARAMETER.test(arg) || /^-[a-zA-Z]{1,4}$/.test(arg) && /[rR]/.test(arg));

const BROAD_DELETE_REASON = 'Recursive deletion of a root, home or working directory is blocked.';

// Git Bash writes C:\Users as /c/Users.
function toNativePath(target) {
  return process.platform === 'win32' ? target.replace(/^\/([a-z])(?=\/|$)/i, '$1:') : target;
}

// True for the home and working directories and for every directory that contains them.
function containsHomeOrWorkingDirectory(target, workingDirectory, homeDirectory) {
  const directory = path.resolve(workingDirectory, `${target.replace(/\/\*$/, '')}/`);
  return [homeDirectory, path.resolve(workingDirectory)].some((kept) => {
    const relative = path.relative(directory, kept);
    return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
  });
}

function isBroadDeleteTarget(target, workingDirectory, homeDirectory) {
  const nativeTarget = toNativePath(target.replace(/\\/g, '/').replace(/\/+$/, ''));
  const normalized = nativeTarget.toLowerCase();
  if (nativeTarget !== '' && containsHomeOrWorkingDirectory(nativeTarget, workingDirectory, homeDirectory)) return true;
  return BROAD_DELETE_TARGETS.has(normalized) || POWERSHELL_BROAD_DELETE_TARGET.test(normalized) || /^[a-z]:(\/\*)?$/.test(normalized);
}

function findBroadDeleteReason(binary, args, workingDirectory, homeDirectory) {
  const deletesRecursively =
    ((binary === 'rm' || POWERSHELL_DELETE_COMMANDS.has(binary)) && hasRecursiveFlag(args)) ||
    (CMD_DELETE_COMMANDS.has(binary) && args.some((arg) => arg.toLowerCase() === '/s'));
  if (!deletesRecursively) return null;
  const targets = args.filter((arg) => !isFlag(arg) && arg.toLowerCase() !== '/s' && arg.toLowerCase() !== '/q');
  return targets.some((target) => isBroadDeleteTarget(target, workingDirectory, homeDirectory)) ? BROAD_DELETE_REASON : null;
}

// Reads cmdlet arguments into lists of values: positional plus one list per value parameter (names may be abbreviated).
function readPowerShellArguments(args) {
  const values = Object.fromEntries(['positional', ...POWERSHELL_VALUE_PARAMETERS].map((name) => [name, []]));
  for (let index = 0; index < args.length; index += 1) {
    const [, flag, joinedValue] = /^-([A-Za-z]+)(?::(.*))?$/.exec(args[index]) || [];
    const name = flag?.length > 1 && POWERSHELL_VALUE_PARAMETERS.find((parameter) => parameter.startsWith(flag.toLowerCase()));
    if (!flag) values.positional.push(...args[index].split(','));
    else if (name && joinedValue) values[name].push(...joinedValue.split(','));
    else if (name) values[name].push(...(args[(index += 1)] || '').split(','));
  }
  return values;
}

const listPathValues = ({ positional, path: paths, literalpath }) => [...positional, ...paths, ...literalpath];

function selectsEverythingIn(targets, filters, workingDirectory, homeDirectory) {
  const isNarrowed = filters.length > 0 && filters.every((filter) => !/^\*(\.\*)?$/.test(filter));
  return !isNarrowed && targets.some((target) => isBroadDeleteTarget(target, workingDirectory, homeDirectory));
}

// Without a path Remove-Item deletes what the previous segment lists: Get-ChildItem C:\ | Remove-Item -Recurse.
function findPowerShellDeleteReason(binary, args, previousTokens, workingDirectory, homeDirectory) {
  if (binary !== 'rm' && !POWERSHELL_DELETE_COMMANDS.has(binary) && !CMD_DELETE_COMMANDS.has(binary)) return null;
  const removal = readPowerShellArguments(args);
  let targets = listPathValues(removal);
  let filters = [...removal.filter, ...removal.include];
  let isRecursive = hasRecursiveFlag(args);
  if (targets.length === 0 && previousTokens.length > 0 && POWERSHELL_LIST_COMMANDS.has(getBinaryName(previousTokens[0]))) {
    const listing = readPowerShellArguments(previousTokens.slice(1));
    const namedPaths = [...listing.path, ...listing.literalpath];
    const positionalPaths = namedPaths.length > 0 ? [] : listing.positional.slice(0, 1);
    targets = [...namedPaths, ...positionalPaths];
    if (targets.length === 0) targets = ['.'];
    filters = [...filters, ...listing.filter, ...listing.include, ...listing.positional.slice(positionalPaths.length)];
    isRecursive = isRecursive || previousTokens.some((token) => POWERSHELL_RECURSE_PARAMETER.test(token));
  }
  return isRecursive && selectsEverythingIn(targets, filters, workingDirectory, homeDirectory) ? BROAD_DELETE_REASON : null;
}

const GIT_VALUE_OPTIONS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env', '--attr-source']);

function getGitSubcommand(args) {
  let index = 0;
  while (index < args.length && isFlag(args[index])) index += GIT_VALUE_OPTIONS.has(args[index]) ? 2 : 1;
  return { name: args[index], rest: args.slice(index + 1) };
}

function isForcePush(rest) {
  return hasLongFlag(rest, '--force') || hasLongFlag(rest, '--force-with-lease') || hasLongFlag(rest, '--force-if-includes') || hasLongFlag(rest, '--mirror') || hasShortFlag(rest, 'f');
}

function isRemoteBranchDeletion(rest) {
  return hasLongFlag(rest, '--delete') || hasLongFlag(rest, '--prune') || hasShortFlag(rest, 'd') || rest.some((arg) => /^:[^\s:]/.test(arg));
}

function isForceRefspec(rest) {
  return rest.some((arg) => /^\+\S/.test(arg));
}

function findDestructiveGitReason(args) {
  const { name, rest } = getGitSubcommand(args);
  if (name === 'push' && (isForcePush(rest) || isForceRefspec(rest))) return 'git push --force (and force-with-lease, mirror) is blocked.';
  if (name === 'push' && isRemoteBranchDeletion(rest)) return 'Deleting remote branches with git push is blocked.';
  if (name === 'reset' && rest.includes('--hard')) return 'git reset --hard is blocked.';
  if (name === 'clean' && (hasShortFlag(rest, 'f') || hasLongFlag(rest, '--force')) && !hasShortFlag(rest, 'n') && !hasLongFlag(rest, '--dry-run')) {
    return 'git clean with force is blocked.';
  }
  const isBranchDeletion = hasShortFlag(rest, 'D') || ((hasLongFlag(rest, '--delete') || hasShortFlag(rest, 'd')) && (hasLongFlag(rest, '--force') || hasShortFlag(rest, 'f')));
  if (name === 'branch' && isBranchDeletion) return 'Force-deleting branches is blocked.';
  return null;
}

const GH_DELETE_WORD = /^(?:\w+-)?delete(?:-\w+)?$/;
const GH_LOCAL_GROUPS = new Set(['alias', 'cache']);
const GH_FORCE_FIELD = /^(?:-[fF]|--(?:raw-)?field=)?force=true$/;
const GH_COMMIT_MESSAGE_FIELD = /^(?:-[fF]|--(?:raw-)?field=)?(?:commit\[)?message\]?=/;

// The command words of a gh call, without flags and without the value of -R/--repo.
function getGhWords(args) {
  return getPositionalArgs(args.filter((arg, index) => !['-R', '--repo'].includes(args[index - 1])));
}

function isGhApiDestructive(args) {
  const isDeleteMethod = args.some((arg, index) => /^(?:-X=?|--method=)delete$/i.test(arg) || (/^delete$/i.test(arg) && ['-X', '--method'].includes(args[index - 1])));
  return isDeleteMethod || args.some((arg) => GH_FORCE_FIELD.test(arg) || /\bdelete[A-Z]\w*\s*\(/.test(arg));
}

// Deletions on GitHub and forced updates; deleting a merged branch with `gh pr merge --delete-branch` is allowed.
function findDestructiveGhReason(args) {
  const [group, action, subaction] = getGhWords(args);
  if (group === 'api') return isGhApiDestructive(args) ? 'Deleting or forcing through gh api is blocked.' : null;
  if (group === 'repo' && action === 'sync' && hasLongFlag(args, '--force')) return 'gh repo sync --force is blocked.';
  if (GH_LOCAL_GROUPS.has(group) || group === 'search') return null;
  const isDeletion = GH_DELETE_WORD.test(action) || (['secret', 'variable'].includes(group) && action === 'remove')
    || (group === 'repo' && ['autolink', 'deploy-key'].includes(action) && subaction === 'delete');
  return isDeletion ? 'Deleting GitHub resources with gh is blocked.' : null;
}

// gh writes a commit message when it merges a pull request or calls the API with a message field.
function isGhCommit(tokens) {
  if (getBinaryName(tokens[0]) !== 'gh') return false;
  const [group, action] = getGhWords(tokens.slice(1));
  return (group === 'pr' && action === 'merge') || (group === 'api' && tokens.some((token) => GH_COMMIT_MESSAGE_FIELD.test(token)));
}

function getPositionalArgs(args) {
  return args.filter((arg) => !isFlag(arg));
}

function startsWithWords(words, prefix) {
  return prefix.every((word, index) => words[index] === word);
}

function isDryRun(args) {
  return args.some((arg, index) => arg === '--dry-run=true' || (arg === '--dry-run' && args[index + 1] !== 'false'));
}

// The same option can take a value in one tool and not in another, so both readings are checked.
function listSubcommandReadings(binary, args) {
  const readings = [getPositionalArgs(args), getPositionalArgs(args.filter((arg, index) => !PUBLISH_VALUE_OPTIONS.has(args[index - 1])))];
  return readings.map((words) => (binary === 'yarn' && words[0] === 'workspace' ? words.slice(2) : words));
}

function findPublishReason(binary, args, isProductionEnvironment) {
  if (isDryRun(args)) return null;
  const readings = listSubcommandReadings(binary, args);
  const isPublishCommand = PUBLISH_COMMANDS.some(([name, words]) => name === binary && readings.some((reading) => startsWithWords(reading, words)));
  const isProductionDeploy = PRODUCTION_FLAG_DEPLOYERS.has(binary) && (hasLongFlag(args, '--prod') || hasLongFlag(args, '--production'));
  const isProductionMigration = isProductionEnvironment && args.some((arg) => /migrate/i.test(arg));
  return isPublishCommand || isProductionDeploy || isProductionMigration ? 'Publish, deploy and production migration commands are blocked.' : null;
}

const SENSITIVE_READ_REASON = 'Reading sensitive files (.env, keys, credentials, .git) is blocked.';

const COORDINATOR_READ_REASON = 'Cimosa: the coordinator does not read code. Ask the cimosa:needle subagent, which reads and changes it.';

// shortcut: an existing file, resolved without following links; a link into the project from outside is not seen, upgrade with realpath if it matters.
function isProjectCodeFile(arg, workingDirectory, homeDirectory, knownRoot) {
  try {
    const absolute = path.resolve(workingDirectory, arg.replace(/^~(?=$|[\/])/, () => homeDirectory));
    if (!fs.statSync(absolute).isFile()) return false;
    const projectRoot = knownRoot || getProjectRoot(workingDirectory);
    const file = path.relative(projectRoot, absolute).split(path.sep).join('/');
    if (file.startsWith('..') || path.isAbsolute(file)) return false;
    return !isReviewExempt({ file, oldMode: '100644', newMode: '100644' }, loadConfig(projectRoot).testPaths);
  } catch {
    return false;
  }
}

const findCoordinatorReadReason = (paths, { isCoordinator, workingDirectory, homeDirectory, projectRoot }) =>
  isCoordinator && paths.some((value) => isProjectCodeFile(value, workingDirectory, homeDirectory, projectRoot)) ? COORDINATOR_READ_REASON : null;

function findSensitiveReadReason(binary, args, context) {
  if (!FILE_READER_COMMANDS.has(binary)) return null;
  const files = args.filter((arg) => !isFlag(arg));
  return files.some(isSensitivePath) ? SENSITIVE_READ_REASON : findCoordinatorReadReason(files, context);
}

// The Select-String pattern and the -Exclude values are not files that are read.
function findPowerShellReadReason(binary, tokens, previousTokens, context) {
  const values = readPowerShellArguments(tokens.slice(1));
  const isSearch = POWERSHELL_SEARCH_COMMANDS.has(binary);
  if (isSearch && values.pattern.length === 0) values.positional.shift();
  const isReader = isSearch || FILE_READER_COMMANDS.has(binary) || POWERSHELL_COPY_COMMANDS.has(binary);
  const isCmdletRead = isReader && [...listPathValues(values), ...values.filter, ...values.include].some(isSensitivePath);
  const isDotnetRead = DOTNET_FILE_READ.test(previousTokens.at(-1) || '') && tokens.flatMap((token) => token.split(',')).some(isSensitivePath);
  if (isCmdletRead || isDotnetRead) return SENSITIVE_READ_REASON;
  return FILE_READER_COMMANDS.has(binary) ? findCoordinatorReadReason(listPathValues(values), context) : null;
}

function extractInlineScript(binary, args) {
  if (binary === 'eval') return args.join(' ');
  const flags = POSIX_SHELL_COMMANDS.has(binary) ? POSIX_INLINE_SCRIPT_FLAGS : INLINE_SCRIPT_FLAGS;
  const flagIndex = args.findIndex((arg) => flags.test(arg));
  return flagIndex === -1 ? '' : args.slice(flagIndex + 1).join(' ');
}

function findSegmentDenyReason(rawTokens, previousTokens, { isPowerShell, nesting, isProductionSession, workingDirectory, homeDirectory, isCoordinator, projectRoot }) {
  const tokens = stripWrappers(rawTokens, isPowerShell);
  if (tokens.length === 0) return null;
  const binary = getBinaryName(tokens[0]);
  const args = tokens.slice(1);
  if (SHELL_COMMANDS.has(binary) || (binary === 'eval' && !isPowerShell)) {
    const nested = { isPowerShell: POWERSHELL_COMMANDS.has(binary), isCmd: binary === 'cmd', nesting: nesting + 1, workingDirectory, homeDirectory, isCoordinator, projectRoot };
    return nesting < MAX_SHELL_NESTING ? findDenyReason(extractInlineScript(binary, args), nested) : null;
  }
  const isProductionEnvironment = isProductionSession || rawTokens.some((token) => PRODUCTION_ENVIRONMENT_ASSIGNMENT.test(token));
  return (
    (isPowerShell ? findPowerShellDeleteReason(binary, args, previousTokens, workingDirectory, homeDirectory) : findBroadDeleteReason(binary, args, workingDirectory, homeDirectory)) ||
    (binary === 'git' ? findDestructiveGitReason(args) : null) ||
    (binary === 'gh' ? findDestructiveGhReason(args) : null) ||
    findPublishReason(binary, args, isProductionEnvironment) ||
    (isPowerShell ? findPowerShellReadReason(binary, tokens, previousTokens, { isCoordinator, workingDirectory, homeDirectory, projectRoot }) : findSensitiveReadReason(binary, args, { isCoordinator, workingDirectory, homeDirectory, projectRoot }))
  );
}

// R18, R19 (shell side, best effort) and R20: independent of the configured level.
function findDenyReason(command, { isPowerShell = false, isCmd = false, nesting = 0, workingDirectory = process.cwd(), homeDirectory = os.homedir(), isCoordinator = false, projectRoot } = {}) {
  const isProductionSession = isPowerShell && POWERSHELL_PRODUCTION_ASSIGNMENT.test(command);
  let previousTokens = [];
  for (const segment of tokenizeCommand(command, isPowerShell, isCmd)) {
    const reason = findSegmentDenyReason(segment, previousTokens, { isPowerShell, nesting, isProductionSession, workingDirectory, homeDirectory, isCoordinator, projectRoot });
    if (reason) return reason;
    previousTokens = stripWrappers(segment, isPowerShell);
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
function findAiAttributionReason(command, workingDirectory, isPowerShell = false) {
  const commits = tokenizeCommand(command, isPowerShell).map((tokens) => stripWrappers(tokens, isPowerShell)).filter((tokens) => tokens.length > 0 && (isGitCommit(tokens) || isGhCommit(tokens)));
  const mentionsCommit = commits.length > 0 || /\bgit\b[^\n]*\bcommit\b/.test(command);
  if (!mentionsCommit) return null;
  const texts = [command, ...commits.map((tokens) => readCommitMessageFile(findCommitMessageFile(tokens), workingDirectory))];
  const hasAttribution = texts.some(hasAiAttribution);
  return hasAttribution ? 'Commit messages must not contain Co-Authored-By trailers or AI attribution.' : null;
}

function hasAiAttribution(text) {
  return AI_ATTRIBUTION_PATTERNS.some((pattern) => pattern.test(text));
}

module.exports = { tokenizeCommand, hasAiAttribution, findDenyReason, findAiAttributionReason };
