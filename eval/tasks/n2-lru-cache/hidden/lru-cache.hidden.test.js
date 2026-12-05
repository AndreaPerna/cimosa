'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { LruCache } = require('../src/lru-cache');

test('get refreshes recency', () => {
  const cache = new LruCache(2);
  cache.set('a', 1);
  cache.set('b', 2);
  cache.get('a');
  cache.set('c', 3);
  assert.equal(cache.has('b'), false);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('c'), 3);
});

test('set on an existing key replaces the value and refreshes recency', () => {
  const cache = new LruCache(2);
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('a', 10);
  assert.equal(cache.size, 2);
  cache.set('c', 3);
  assert.equal(cache.has('b'), false);
  assert.equal(cache.get('a'), 10);
});

test('has does not refresh recency', () => {
  const cache = new LruCache(2);
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.has('a'), true);
  cache.set('c', 3);
  assert.equal(cache.has('a'), false);
});

test('delete reports whether the key existed and frees a slot', () => {
  const cache = new LruCache(2);
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.delete('a'), true);
  assert.equal(cache.delete('a'), false);
  assert.equal(cache.size, 1);
  cache.set('c', 3);
  assert.equal(cache.has('b'), true);
});

test('capacity one keeps only the latest entry', () => {
  const cache = new LruCache(1);
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.has('a'), false);
  assert.equal(cache.get('b'), 2);
});

test('undefined values are stored and refreshed', () => {
  const cache = new LruCache(2);
  cache.set('a', undefined);
  cache.set('b', 2);
  assert.equal(cache.has('a'), true);
  assert.equal(cache.get('a'), undefined);
  cache.set('c', 3);
  assert.equal(cache.has('b'), false);
});

test('rejects invalid capacities', () => {
  for (const capacity of [-1, 1.5, '2', NaN, undefined]) {
    assert.throws(() => new LruCache(capacity), RangeError, String(capacity));
  }
});
