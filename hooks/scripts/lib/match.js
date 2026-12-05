'use strict';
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

function toProjectRelativePath(projectRoot, filePath) {
  const absolute = path.resolve(projectRoot, filePath);
  return normalizePath(path.relative(projectRoot, absolute));
}

module.exports = { normalizePath, matchesGlob, matchesAnyGlob, isSensitivePath, toProjectRelativePath };
