'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { formatRanges } = require('../src/ranges');

test('collapses runs of three or more', () => {
  assert.equal(formatRanges([1, 2, 3, 5, 7, 8, 9]), '1-3,5,7-9');
});

test('keeps runs of two as separate numbers', () => {
  assert.equal(formatRanges([10, 11, 13]), '10,11,13');
});

test('returns an empty string for an empty array', () => {
  assert.equal(formatRanges([]), '');
});
