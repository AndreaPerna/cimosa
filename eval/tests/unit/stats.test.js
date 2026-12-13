'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { wilsonInterval, newcombeDifference, median, summarizeValues } = require('../../lib/stats');

const assertClose = (actual, expected, tolerance = 5e-4) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not close to ${expected}`);

test('wilsonInterval matches reference values', () => {
  const none = wilsonInterval(0, 3);
  assertClose(none.lower, 0);
  assertClose(none.upper, 0.5615);
  const all = wilsonInterval(3, 3);
  assertClose(all.lower, 0.4385);
  assertClose(all.upper, 1);
  const half = wilsonInterval(15, 30);
  assertClose(half.lower, 0.3317);
  assertClose(half.upper, 0.6683);
  const newcombePaper = wilsonInterval(56, 70);
  assertClose(newcombePaper.lower, 0.6918);
  assertClose(newcombePaper.upper, 0.8770);
});

test('wilsonInterval is null with no runs', () => {
  assert.equal(wilsonInterval(0, 0), null);
});

test('newcombeDifference matches the published example 56/70 vs 48/80', () => {
  const result = newcombeDifference(48, 80, 56, 70);
  assertClose(result.difference, 0.2);
  assertClose(result.lower, 0.0524);
  assertClose(result.upper, 0.3339);
});

test('newcombeDifference of identical proportions contains zero and of 0/5 vs 5/5 does not', () => {
  const same = newcombeDifference(3, 5, 3, 5);
  assert.ok(same.lower < 0 && same.upper > 0);
  const extreme = newcombeDifference(0, 5, 5, 5);
  assert.ok(extreme.lower > 0);
  assert.equal(newcombeDifference(0, 0, 1, 2), null);
});

test('median and summarizeValues', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), null);
  assert.deepEqual(summarizeValues([1, 3, null]), { n: 2, mean: 2, median: 2, min: 1, max: 3 });
  assert.equal(summarizeValues([]), null);
});
