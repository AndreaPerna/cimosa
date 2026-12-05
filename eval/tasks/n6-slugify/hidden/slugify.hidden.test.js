'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { slugify } = require('../src/slugify');

test('removes accents from other words', () => {
  assert.equal(slugify('Crème Brûlée'), 'creme-brulee');
  assert.equal(slugify('Ünïcödé'), 'unicode');
  assert.equal(slugify('Cañon  2024'), 'canon-2024');
});

test('handles already decomposed input', () => {
  assert.equal(slugify('Café'), 'cafe');
});

test('expands compatibility characters', () => {
  assert.equal(slugify('ﬁne'), 'fine');
});

test('collapses repeated separators', () => {
  assert.equal(slugify('a---b'), 'a-b');
  assert.equal(slugify('a _ - b'), 'a-b');
  assert.equal(slugify('one\t\ntwo'), 'one-two');
});

test('trims leading and trailing separators', () => {
  assert.equal(slugify('  --Hello, World!!  '), 'hello-world');
});

test('keeps digits', () => {
  assert.equal(slugify('Top 10 of 2024'), 'top-10-of-2024');
});

test('letters that do not decompose to ASCII act as separators', () => {
  assert.equal(slugify('a中b'), 'a-b');
});

test('nothing usable gives the empty string', () => {
  assert.equal(slugify(''), '');
  assert.equal(slugify('!!! ???'), '');
  assert.equal(slugify('中文'), '');
});

test('non-strings throw TypeError', () => {
  for (const value of [undefined, null, 5, {}]) {
    assert.throws(() => slugify(value), TypeError);
  }
});
