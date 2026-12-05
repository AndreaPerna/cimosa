'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCsvLine } = require('../src/csv');

test('splits plain fields', () => {
  assert.deepEqual(parseCsvLine('a,b,c'), ['a', 'b', 'c']);
});

test('keeps commas inside quoted fields', () => {
  assert.deepEqual(parseCsvLine('a,"b,c",d'), ['a', 'b,c', 'd']);
});

test('removes the surrounding quotes', () => {
  assert.deepEqual(parseCsvLine('"hello",world'), ['hello', 'world']);
});

test('throws on an unterminated quote', () => {
  assert.throws(() => parseCsvLine('a,"b'), { message: /^Unterminated quote/ });
});
