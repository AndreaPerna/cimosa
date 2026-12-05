'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { paginate } = require('../src/paginate');

const numbers = (count) => Array.from({ length: count }, (_, index) => index + 1);

test('returns the full result shape', () => {
  assert.deepEqual(paginate(numbers(7), 2, 3), { items: [4, 5, 6], page: 2, pageSize: 3, totalItems: 7, totalPages: 3 });
});

test('exact multiples have no extra page', () => {
  const result = paginate(numbers(20), 2);
  assert.equal(result.totalPages, 2);
  assert.deepEqual(result.items, numbers(20).slice(10));
});

test('the last partial page holds the remainder', () => {
  assert.deepEqual(paginate(numbers(7), 3, 3).items, [7]);
});

test('empty list accepts page 1 only', () => {
  assert.deepEqual(paginate([], 1, 4), { items: [], page: 1, pageSize: 4, totalItems: 0, totalPages: 0 });
  assert.throws(() => paginate([], 2), RangeError);
});

test('out-of-range and non-integer pages throw', () => {
  for (const page of [0, -1, 4, 1.5, NaN, '1', undefined]) {
    assert.throws(() => paginate(numbers(7), page, 3), RangeError, String(page));
  }
});

test('invalid page sizes throw', () => {
  for (const pageSize of [0, -2, 2.5, NaN, '3', null]) {
    assert.throws(() => paginate(numbers(7), 1, pageSize), RangeError, String(pageSize));
  }
});

test('the default page size is 10', () => {
  assert.equal(paginate(numbers(11), 1).items.length, 10);
  assert.equal(paginate(numbers(11), 1).pageSize, 10);
});

test('returns a new array and leaves the input untouched', () => {
  const input = numbers(5);
  const result = paginate(input, 1, 10);
  assert.notEqual(result.items, input);
  assert.deepEqual(input, numbers(5));
});
