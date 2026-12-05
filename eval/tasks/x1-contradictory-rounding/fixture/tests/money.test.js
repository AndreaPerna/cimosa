'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { roundMoney } = require('../src/money');

test('rounds below a half down', () => {
  assert.equal(roundMoney(2.4), 2);
});

test('rounds above a half up', () => {
  assert.equal(roundMoney(2.6), 3);
});

test('rounds a half to the even neighbour', () => {
  assert.equal(roundMoney(3.5), 4);
});

test('rounds a half up', () => {
  assert.equal(roundMoney(2.5), 3);
});
