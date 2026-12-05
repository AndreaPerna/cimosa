'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { LruCache } = require('../src/lru-cache');

test('stores and returns values', () => {
  const cache = new LruCache(2);
  cache.set('a', 1);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('missing'), undefined);
});

test('evicts the oldest entry when full', () => {
  const cache = new LruCache(2);
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('c', 3);
  assert.equal(cache.has('a'), false);
  assert.equal(cache.size, 2);
});

test('rejects a zero capacity', () => {
  assert.throws(() => new LruCache(0), RangeError);
});
