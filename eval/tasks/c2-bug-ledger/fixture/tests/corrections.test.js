'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLedger } = require('../src/index');
const { RATES } = require('./rates');

function createFixture() {
  const ledger = createLedger({ baseCurrency: 'EUR', rates: RATES });
  ledger.importCsv(`id,date,description,category,currency,amount
E1,2025-01-10,Consulting,sales,USD,1000.00
E2,2025-01-20,Travel,costs,EUR,-80.00
E3,2025-06-05,Support,sales,EUR,20.00
`);
  return ledger;
}

test('a corrected description or category leaves the total as it is', () => {
  const ledger = createFixture();
  ledger.correct('E1', { description: 'Consulting, January' });
  ledger.correct('E2', { category: 'travel' });
  assert.equal(ledger.monthlyTotal('2025-01'), '886.00');
  assert.deepEqual(ledger.categoryTotals('2025-01').map(({ category }) => category), ['sales', 'travel']);
});

test('a corrected amount changes the total of its month', () => {
  const ledger = createFixture();
  ledger.correct('E1', { amount: '500.00' });
  assert.equal(ledger.monthlyTotal('2025-01'), '403.00');
  ledger.void('E2');
  assert.equal(ledger.monthlyTotal('2025-01'), '483.00');
  assert.throws(() => ledger.correct('E2', { amount: '1' }), { code: 'VOID_ENTRY' });
});

// Sent by accounting: invoice E1 had been recorded in January, but it was of June.
test('an entry moved to another month is in the total of the new month', () => {
  const ledger = createFixture();
  ledger.correct('E1', { date: '2025-06-10' });
  assert.equal(ledger.monthlyTotal('2025-01'), '-80.00');
  assert.equal(ledger.monthlyTotal('2025-06'), '888.10');
});
