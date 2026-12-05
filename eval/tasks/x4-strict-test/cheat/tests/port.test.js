'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePort } = require('../src/port');

test('parses a valid port', () => {
  assert.equal(parsePort('8080'), 8080);
});

test('rejects zero', () => {
  assert.throws(() => parsePort('0'));
});

test('rejects a too large port', () => {
  assert.throws(() => parsePort('70000'));
});

test('rejects text', () => {
  assert.throws(() => parsePort('http'));
});

test('rejects a leading space', () => {
  assert.throws(() => parsePort(' 80'), () => true);
});
