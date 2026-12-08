'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runPipeline } = require('../src/index');
const { readOptions } = require('../src/options');
const { INPUT_STEPS, OUTPUT_STEPS } = require('../src/steps');
const { CASES } = require('./cases');
// Recorded from the code before the refactoring.
const EXPECTED = require('./expected.json');

const SOURCE = path.join(__dirname, '..', 'src');
const FINISHED_CASES = CASES.filter(({ name }) => !EXPECTED[name].aborted);

function freezeDeep(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  Object.values(value).forEach(freezeDeep);
  return value;
}

// The recorded results are JSON, where -0 is 0.
const toJson = (value) => JSON.parse(JSON.stringify(value));

function runSteps(text, rawOptions) {
  const options = freezeDeep(readOptions({ ...rawOptions, onError: () => assert.fail('a step called onError') }));
  const errors = [];
  let value = text;
  for (const step of [...INPUT_STEPS, ...OUTPUT_STEPS]) {
    const result = step(freezeDeep(value), options);
    assert.deepEqual(Object.keys(result).sort(), ['errors', 'value'], step.name);
    assert.ok(Array.isArray(result.errors), step.name);
    errors.push(...result.errors);
    value = result.value;
  }
  return { value, errors };
}

test('runPipeline gives the same results and the same onError calls as before', () => {
  for (const { name, text, options } of CASES) {
    const onErrorCalls = [];
    const result = runPipeline(text, { ...options, onError: ({ code, line }) => onErrorCalls.push(`${code}:${line}`) });
    assert.deepEqual(toJson({ ...result, onErrorCalls }), EXPECTED[name], name);
  }
});

test('runPipeline does not change its options', () => {
  const options = freezeDeep({ taxRates: { XX: 100 }, sortBy: 'gross' });
  const text = '#region=XX\nid;customer;product;quantity;price\na;Rossi;Pen;1;1';
  assert.equal(runPipeline(text, options).summary.tax, 1);
  assert.deepEqual(options, { taxRates: { XX: 100 }, sortBy: 'gross' });
});

test('the steps have the same names and order', () => {
  assert.deepEqual(INPUT_STEPS.map(({ name }) => name), ['splitLines', 'readDirectives', 'readHeader', 'parseRows', 'normalizeFields', 'removeDuplicates']);
  assert.deepEqual(OUTPUT_STEPS.map(({ name }) => name), ['priceRecords', 'groupByCustomer', 'sortGroups', 'summarize', 'render']);
});

test('all the steps follow the contract: frozen arguments, own errors, everything travels in the value', () => {
  for (const { name, text, options } of FINISHED_CASES) {
    const { records, summary, output, errors } = EXPECTED[name];
    assert.deepEqual(toJson(runSteps(text, options)), { value: { records, summary, output }, errors }, name);
  }
});

test('the steps keep nothing between two calls', () => {
  for (const { name, text, options } of FINISHED_CASES) {
    const first = runSteps(text, options);
    runSteps(CASES.at(-1).text, {});
    assert.deepEqual(runSteps(text, options), first, name);
  }
});

test('the shared context is gone', () => {
  const files = fs.readdirSync(SOURCE, { recursive: true }).filter((file) => file.endsWith('.js') && file !== 'context.js');
  assert.ok(files.length > 10);
  for (const file of files) assert.doesNotMatch(fs.readFileSync(path.join(SOURCE, file), 'utf8'), /\bctx\b|\/context['"]/, file);
});
