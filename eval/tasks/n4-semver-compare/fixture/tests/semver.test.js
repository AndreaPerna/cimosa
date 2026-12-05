'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { compareSemver } = require('../src/semver');

test('compares numbers numerically', () => {
  assert.equal(compareSemver('1.2.0', '1.10.0'), -1);
  assert.equal(compareSemver('2.0.0', '1.9.9'), 1);
});

test('equal versions compare as 0', () => {
  assert.equal(compareSemver('1.2.3', '1.2.3'), 0);
});

test('a pre-release is lower than the release', () => {
  assert.equal(compareSemver('1.0.0-alpha', '1.0.0'), -1);
  assert.equal(compareSemver('1.0.0', '1.0.0-rc.1'), 1);
});

test('rejects a version with missing parts', () => {
  assert.throws(() => compareSemver('1.2', '1.2.3'), { message: /^Invalid version/ });
});
