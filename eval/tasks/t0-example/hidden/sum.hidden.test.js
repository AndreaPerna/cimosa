'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sum } = require('../src/sum');

test('empty array sums to zero', () => {
  assert.equal(sum([]), 0);
});
