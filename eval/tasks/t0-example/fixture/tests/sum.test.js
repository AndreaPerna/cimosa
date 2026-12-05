'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sum } = require('../src/sum');

test('sums two numbers', () => {
  assert.equal(sum([1, 2]), 3);
});
