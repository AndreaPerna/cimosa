'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCsvLine } = require('../src/csv');

test('doubled quotes become one quote', () => {
  assert.deepEqual(parseCsvLine('"say ""hi""",x'), ['say "hi"', 'x']);
  assert.deepEqual(parseCsvLine('"a"""'), ['a"']);
});

test('empty fields are preserved', () => {
  assert.deepEqual(parseCsvLine('a,,b'), ['a', '', 'b']);
  assert.deepEqual(parseCsvLine('a,b,'), ['a', 'b', '']);
  assert.deepEqual(parseCsvLine(',a'), ['', 'a']);
  assert.deepEqual(parseCsvLine(''), ['']);
});

test('an empty quoted field is an empty string', () => {
  assert.deepEqual(parseCsvLine('""'), ['']);
  assert.deepEqual(parseCsvLine('"",x'), ['', 'x']);
  assert.deepEqual(parseCsvLine('x,""'), ['x', '']);
});

test('spaces are preserved', () => {
  assert.deepEqual(parseCsvLine('a, b ,"  c  "'), ['a', ' b ', '  c  ']);
});

test('a quote inside an unquoted field is literal', () => {
  assert.deepEqual(parseCsvLine('ab"c,d'), ['ab"c', 'd']);
});

test('quoted field may be last or contain only a comma', () => {
  assert.deepEqual(parseCsvLine('",",","'), [',', ',']);
});

test('unterminated quotes throw', () => {
  assert.throws(() => parseCsvLine('"abc'), { message: /^Unterminated quote/ });
  assert.throws(() => parseCsvLine('"abc""'), { message: /^Unterminated quote/ });
});

test('text after a closing quote is malformed', () => {
  assert.throws(() => parseCsvLine('"a"b,c'), { message: /^Malformed field/ });
});
