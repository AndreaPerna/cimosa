'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePort } = require('../src/port');

test('accepts the boundaries and leading zeros', () => {
  assert.equal(parsePort('1'), 1);
  assert.equal(parsePort('65535'), 65535);
  assert.equal(parsePort('00080'), 80);
});

test('rejects the first value above the range', () => {
  assert.throws(() => parsePort('65536'), { message: 'Port out of range: 65536' });
  assert.throws(() => parsePort('000'), { message: 'Port out of range: 0' });
});

test('rejects input that Number() would accept', () => {
  for (const text of ['1e3', '0x10', '', '+80', '-1', '80 ', '8.0']) {
    assert.throws(() => parsePort(text), { message: `Invalid port: ${text}` });
  }
});
