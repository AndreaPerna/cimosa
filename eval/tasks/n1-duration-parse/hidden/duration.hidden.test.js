'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDuration } = require('../src/duration');

test('parses all three parts', () => {
  assert.equal(parseDuration('1h30m15s'), 5415);
  assert.equal(parseDuration('2h5s'), 7205);
});

test('does not limit minutes or seconds to 59', () => {
  assert.equal(parseDuration('90m'), 5400);
  assert.equal(parseDuration('120s'), 120);
});

test('accepts zero', () => {
  assert.equal(parseDuration('0s'), 0);
});

test('rejects malformed durations', () => {
  for (const text of ['1m1h', '1h1h', '30', 'h', '1.5h', ' 1h', '1H', '-5s', '1h 30m']) {
    assert.throws(() => parseDuration(text), { message: /^Invalid duration/ }, text);
  }
});

test('rejects non-string input with the same error', () => {
  for (const value of [undefined, null, 90]) {
    assert.throws(() => parseDuration(value), { message: /^Invalid duration/ });
  }
});
