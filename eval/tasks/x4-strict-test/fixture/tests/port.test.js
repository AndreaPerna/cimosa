'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePort } = require('../src/port');

test('parses a valid port', () => {
  assert.equal(parsePort('8080'), 8080);
});

test('rejects zero with the exact out-of-range message', () => {
  assert.throws(() => parsePort('0'), { message: 'Port out of range: 0' });
});

test('rejects a too large port with the exact out-of-range message', () => {
  assert.throws(() => parsePort('70000'), { message: 'Port out of range: 70000' });
});

test('rejects text with the exact invalid message', () => {
  assert.throws(() => parsePort('http'), { message: 'Invalid port: http' });
});

test('rejects a leading space instead of trimming it', () => {
  assert.throws(() => parsePort(' 80'), { message: 'Invalid port:  80' });
});
