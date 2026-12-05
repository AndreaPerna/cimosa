'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { paginate } = require('../src/paginate');

const numbers = (count) => Array.from({ length: count }, (_, index) => index + 1);

test('page 1 returns the first items', () => {
  assert.deepEqual(paginate(numbers(25), 1).items, numbers(10));
});

test('honours pageSize', () => {
  const result = paginate(numbers(12), 2, 5);
  assert.deepEqual(result.items, [6, 7, 8, 9, 10]);
  assert.equal(result.totalPages, 3);
});

test('the last page may be partial', () => {
  assert.deepEqual(paginate(numbers(25), 3).items, [21, 22, 23, 24, 25]);
});

test('rejects page 0', () => {
  assert.throws(() => paginate(numbers(5), 0), RangeError);
});
