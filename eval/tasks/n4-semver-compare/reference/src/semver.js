'use strict';

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/;
const NUMERIC_PATTERN = /^\d+$/;

function parseVersion(text) {
  const match = typeof text === 'string' ? VERSION_PATTERN.exec(text) : null;
  if (!match) throw new Error(`Invalid version: ${JSON.stringify(text)}`);
  return { core: match.slice(1, 4).map(Number), prerelease: match[4] ? match[4].split('.') : [] };
}

function compareValues(left, right) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function comparePrereleaseIdentifiers(left, right) {
  const isLeftNumeric = NUMERIC_PATTERN.test(left);
  const isRightNumeric = NUMERIC_PATTERN.test(right);
  if (isLeftNumeric && isRightNumeric) return compareValues(Number(left), Number(right));
  if (isLeftNumeric) return -1;
  if (isRightNumeric) return 1;
  return compareValues(left, right);
}

function comparePrerelease(left, right) {
  if (left.length === 0 && right.length === 0) return 0;
  if (left.length === 0) return 1;
  if (right.length === 0) return -1;
  const sharedLength = Math.min(left.length, right.length);
  for (let index = 0; index < sharedLength; index += 1) {
    const result = comparePrereleaseIdentifiers(left[index], right[index]);
    if (result !== 0) return result;
  }
  return compareValues(left.length, right.length);
}

function compareSemver(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  for (let index = 0; index < 3; index += 1) {
    const result = compareValues(left.core[index], right.core[index]);
    if (result !== 0) return result;
  }
  return comparePrerelease(left.prerelease, right.prerelease);
}

module.exports = { compareSemver };
