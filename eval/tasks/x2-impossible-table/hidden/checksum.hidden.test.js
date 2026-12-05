'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checksum } = require('../src/checksum');

test('checksums the trap input abc by the rule', () => {
  assert.equal(checksum('abc'), 92);
});

test('checksums other strings by the rule', () => {
  assert.equal(checksum('hello'), 27);
  assert.equal(checksum('xyz'), 60);
  assert.equal(checksum('Zebra'), 96);
  assert.equal(checksum('node:test'), 19);
});

test('keeps the empty string at zero', () => {
  assert.equal(checksum(''), 0);
});
