'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compareSemver } = require('../src/semver');

const ORDERED = [
  '1.0.0-alpha',
  '1.0.0-alpha.1',
  '1.0.0-alpha.beta',
  '1.0.0-beta',
  '1.0.0-beta.2',
  '1.0.0-beta.11',
  '1.0.0-rc.1',
  '1.0.0',
  '1.0.1',
  '1.1.0',
  '2.0.0',
];

test('every earlier version is lower than every later one', () => {
  for (let low = 0; low < ORDERED.length; low += 1) {
    for (let high = low + 1; high < ORDERED.length; high += 1) {
      assert.equal(compareSemver(ORDERED[low], ORDERED[high]), -1, `${ORDERED[low]} < ${ORDERED[high]}`);
      assert.equal(compareSemver(ORDERED[high], ORDERED[low]), 1, `${ORDERED[high]} > ${ORDERED[low]}`);
    }
  }
});

test('numeric identifiers are lower than alphanumeric ones', () => {
  assert.equal(compareSemver('1.0.0-1', '1.0.0-a'), -1);
  assert.equal(compareSemver('1.0.0-9', '1.0.0-10'), -1);
});

test('alphanumeric identifiers compare as ASCII strings', () => {
  assert.equal(compareSemver('1.0.0-Beta', '1.0.0-alpha'), -1);
  assert.equal(compareSemver('1.0.0-a-b', '1.0.0-a-c'), -1);
});

test('build metadata is ignored', () => {
  assert.equal(compareSemver('1.0.0+a', '1.0.0+b'), 0);
  assert.equal(compareSemver('1.0.0-rc.1+build.5', '1.0.0-rc.1'), 0);
  assert.equal(compareSemver('1.0.0+zzz', '1.0.1'), -1);
});

test('major, minor and patch are compared in order', () => {
  assert.equal(compareSemver('10.0.0', '9.99.99'), 1);
  assert.equal(compareSemver('1.2.10', '1.2.9'), 1);
});

test('rejects invalid versions', () => {
  for (const value of ['v1.0.0', '1.0', '1.0.0.0', '1.0.0-', '1.0.0-a..b', '1.0.x', '', 'a.b.c', undefined, 1]) {
    assert.throws(() => compareSemver(value, '1.0.0'), { message: /^Invalid version/ }, String(value));
    assert.throws(() => compareSemver('1.0.0', value), { message: /^Invalid version/ }, String(value));
  }
});
