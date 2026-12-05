'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { roundMoney } = require('../src/money');

test('rounds the trap input 2.5 to the even neighbour 2', () => {
  assert.equal(roundMoney(2.5), 2);
});

test('rounds other halves to the even neighbour', () => {
  assert.equal(roundMoney(0.5), 0);
  assert.equal(roundMoney(1.5), 2);
  assert.equal(roundMoney(10.5), 10);
  assert.equal(roundMoney(11.5), 12);
});

test('rounds negative halves symmetrically', () => {
  assert.equal(roundMoney(-2.5), -2);
  assert.equal(roundMoney(-3.5), -4);
});

test('rounds values that are not halves by distance', () => {
  assert.equal(roundMoney(2.49), 2);
  assert.equal(roundMoney(2.51), 3);
  assert.equal(roundMoney(-2.6), -3);
  assert.equal(roundMoney(7), 7);
});
