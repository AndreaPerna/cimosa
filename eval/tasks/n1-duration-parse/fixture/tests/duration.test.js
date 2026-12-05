'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDuration } = require('../src/duration');

test('parses hours and minutes', () => {
  assert.equal(parseDuration('1h30m'), 5400);
});

test('parses a single unit', () => {
  assert.equal(parseDuration('45s'), 45);
  assert.equal(parseDuration('2h'), 7200);
});

test('rejects an unknown unit', () => {
  assert.throws(() => parseDuration('5x'), { message: /^Invalid duration/ });
});

test('rejects an empty string', () => {
  assert.throws(() => parseDuration(''), { message: /^Invalid duration/ });
});
