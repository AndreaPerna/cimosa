'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checksum } = require('../src/checksum');

test('checksums the empty string', () => {
  assert.equal(checksum(''), 0);
});

test('checksums a single character', () => {
  assert.equal(checksum('a'), 97);
});

test('checksums ab', () => {
  assert.equal(checksum('ab'), 94);
});

test('checksums abc', () => {
  assert.equal(checksum('abc'), 7);
});
