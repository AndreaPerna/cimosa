'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { slugify } = require('../src/slugify');

test('lowercases and joins words', () => {
  assert.equal(slugify('Hello World'), 'hello-world');
});

test('drops punctuation', () => {
  assert.equal(slugify('Hello, World!'), 'hello-world');
});

test('removes accents', () => {
  assert.equal(slugify('Crème'), 'creme');
});

test('rejects non-strings', () => {
  assert.throws(() => slugify(42), TypeError);
});
