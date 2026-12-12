'use strict';
const os = require('node:os');
const path = require('node:path');

const isWindows = process.platform === 'win32';

function normalizePath(filePath) {
  return String(filePath).replace(/\\/g, '/');
}

function normalizeForComparison(filePath, ignoreCase) {
  const normalized = normalizePath(filePath);
  return ignoreCase ? normalized.toLowerCase() : normalized;
}

function escapeRegexCharacter(character) {
  return /[.+^${}()|[\]\\]/.test(character) ? `\\${character}` : character;
}

function globToRegexSource(pattern) {
  let source = '';
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index];
    if (character === '*' && pattern[index + 1] === '*') {
      const followedBySlash = pattern[index + 2] === '/';
      source += followedBySlash ? '(?:.*/)?' : '.*';
      index += followedBySlash ? 2 : 1;
    } else if (character === '*') {
      source += '[^/]*';
    } else if (character === '?') {
      source += '[^/]';
    } else {
      source += escapeRegexCharacter(character);
    }
  }
  return source;
}

// ignoreCase defaults to the Windows behavior; tests pass it explicitly.
function matchesGlob(filePath, pattern, { ignoreCase = isWindows } = {}) {
  const target = normalizeForComparison(filePath, ignoreCase);
  const globSource = globToRegexSource(normalizeForComparison(pattern, ignoreCase));
  return new RegExp(`^${globSource}$`).test(target);
}

function matchesAnyGlob(filePath, patterns, options) {
  return patterns.some((pattern) => matchesGlob(filePath, pattern, options));
}

// Single source for the sensitive-file list (R19); .env.example/.env.sample are templates, not secrets.
function isSensitivePath(filePath) {
  const segments = normalizePath(filePath).toLowerCase().split('/');
  const name = segments[segments.length - 1];
  const isEnvFile = name === '.env' || (name.startsWith('.env.') && !/\.(example|sample)$/.test(name));
  return (
    segments.includes('.git') ||
    isEnvFile ||
    name.endsWith('.pem') ||
    name.endsWith('.key') ||
    name.startsWith('id_rsa') ||
    name.startsWith('credentials')
  );
}

// Names a glob must not be aimed at, and ordinary names: a glob that also matches one of these is a general search.
const SENSITIVE_NAME_EXAMPLES = ['.env', '.env.local', 'x.pem', 'x.key', 'id_rsa', 'credentials', 'credentials.json'];
const ORDINARY_NAME_EXAMPLES = ['index.js', 'x.py', 'x.kt', 'config.json', 'config', 'index', '.gitignore', '.github', 'src'];
const MAX_GLOB_ALTERNATIVES = 1000;

function expandBraces(glob) {
  let alternatives = [glob];
  for (;;) {
    const expanded = alternatives.flatMap((text) => {
      const group = /\{([^{}]*)\}/.exec(text);
      return group ? group[1].split(',').map((option) => text.slice(0, group.index) + option + text.slice(group.index + group[0].length)) : [text];
    });
    if (expanded.length > MAX_GLOB_ALTERNATIVES) throw new Error('the glob has too many alternatives to check');
    if (expanded.every((text, index) => text === alternatives[index])) return expanded;
    alternatives = expanded;
  }
}

const isAimedAt = (segment, names) => {
  const matchesName = (name) => matchesGlob(name, segment, { ignoreCase: true });
  return names.some(matchesName) && !ORDINARY_NAME_EXAMPLES.some(matchesName);
};

// Grep accepts several globs, separated by spaces or commas; those starting with ! only exclude files.
function isSensitiveGlob(globs) {
  return globs.split(/\s+/).flatMap(expandBraces).flatMap((glob) => glob.split(',')).filter((glob) => glob && !glob.startsWith('!')).some((glob) => {
    const pattern = glob.replace(/\[[^\]]+\]/g, '?');
    const segments = normalizePath(pattern).split('/');
    const name = segments.pop();
    const isTemplate = /\.(example|sample)$/i.test(name);
    return isSensitivePath(glob) || (!isTemplate && isAimedAt(name, SENSITIVE_NAME_EXAMPLES)) || [...segments, name].some((segment) => isAimedAt(segment, ['.git']));
  });
}

function toProjectRelativePath(projectRoot, filePath) {
  const absolute = path.resolve(projectRoot, filePath);
  return normalizePath(path.relative(projectRoot, absolute));
}

// os.homedir() with the home of the given environment, as Node reads it (USERPROFILE on Windows, HOME elsewhere).
const homeDirOf = (env) => (isWindows ? env.USERPROFILE : env.HOME) || os.homedir();

module.exports = { homeDirOf, normalizePath, matchesGlob, matchesAnyGlob, isSensitivePath, isSensitiveGlob, toProjectRelativePath };
