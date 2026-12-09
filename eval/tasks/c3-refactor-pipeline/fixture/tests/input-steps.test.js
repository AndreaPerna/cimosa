'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readOptions } = require('../src/options');
const { INPUT_STEPS } = require('../src/steps');

const TEXT = '#color=red\nid;customer;product;quantity;price\na1;Rossi;Pen;3;1,50\na2;Bianchi;Ink;none;2\na1;Verdi;Cap;1;1\n';

function freezeDeep(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  Object.values(value).forEach(freezeDeep);
  return value;
}

// Runs the steps as the contract says, with arguments that cannot be changed.
function runSteps(steps, input) {
  const options = freezeDeep(readOptions());
  const errors = [];
  let value = input;
  for (const step of steps) {
    const result = step(freezeDeep(value), options);
    assert.deepEqual(Object.keys(result).sort(), ['errors', 'value'], step.name);
    errors.push(...result.errors);
    value = result.value;
  }
  return { value, errors };
}

test('the input steps pass values and return their own errors', () => {
  const { value, errors } = runSteps(INPUT_STEPS, TEXT);
  assert.deepEqual(value.records, [{ line: 3, id: 'A1', customer: 'Rossi', product: 'Pen', quantity: 3, unitPrice: 150 }]);
  assert.deepEqual(errors.map(({ code, line }) => [code, line]), [['UNKNOWN_DIRECTIVE', 1], ['INVALID_QUANTITY', 4], ['DUPLICATE_ID', 5]]);
});

test('the input steps keep nothing between two calls', () => {
  assert.deepEqual(runSteps(INPUT_STEPS, TEXT), runSteps(INPUT_STEPS, TEXT));
});
