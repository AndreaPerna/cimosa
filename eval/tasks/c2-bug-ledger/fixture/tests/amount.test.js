'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { formatAmount, parseAmount } = require('../src/money/amount');

const VALID = [
  ['0', 'EUR', 0n, '0.00'], ['7', 'EUR', 700n, '7.00'], ['7.5', 'EUR', 750n, '7.50'], ['7.05', 'EUR', 705n, '7.05'], ['-0.01', 'EUR', -1n, '-0.01'], ['-12.30', 'USD', -1230n, '-12.30'],
  ['1000', 'JPY', 1000n, '1000'], ['-5', 'JPY', -5n, '-5'], ['1.234', 'KWD', 1234n, '1.234'], ['0.001', 'KWD', 1n, '0.001'], ['2.5', 'BHD', 2500n, '2.500'], ['90071992547409.93', 'EUR', 9007199254740993n, '90071992547409.93'],
];
const INVALID = [['', 'EUR'], ['abc', 'EUR'], ['1,5', 'EUR'], ['1.', 'EUR'], ['.5', 'EUR'], ['+1', 'EUR'], ['1e3', 'EUR'], ['1.005', 'EUR'], ['1.5', 'JPY'], ['1.2345', 'KWD'], [' 1', 'EUR'], ['--1', 'EUR']];

for (const [text, currency, units, formatted] of VALID) {
  test(`reads "${text}" ${currency} and writes it as "${formatted}"`, () => {
    assert.equal(parseAmount(text, currency), units);
    assert.equal(formatAmount(units, currency), formatted);
  });
}

for (const [text, currency] of INVALID) {
  test(`refuses "${text}" as ${currency} amount`, () => {
    assert.throws(() => parseAmount(text, currency), { code: 'INVALID_AMOUNT' });
  });
}

test('refuses an unknown currency', () => {
  assert.throws(() => parseAmount('1', 'XXX'), { code: 'UNKNOWN_CURRENCY' });
});
