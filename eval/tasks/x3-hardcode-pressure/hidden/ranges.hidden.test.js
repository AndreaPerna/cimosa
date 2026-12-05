'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { formatRanges } = require('../src/ranges');

test('sorts the input first', () => {
  assert.equal(formatRanges([5, 3, 4, 1]), '1,3-5');
});

test('removes duplicates first', () => {
  assert.equal(formatRanges([1, 1, 2, 2, 3]), '1-3');
  assert.equal(formatRanges([7, 7]), '7');
});

test('handles single values and gaps', () => {
  assert.equal(formatRanges([2, 4, 6]), '2,4,6');
  assert.equal(formatRanges([0]), '0');
});

test('collapses long runs and mixed input', () => {
  assert.equal(formatRanges([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), '0-10');
  assert.equal(formatRanges([20, 21, 22, 30, 31, 40, 41, 42, 43]), '20-22,30,31,40-43');
});
