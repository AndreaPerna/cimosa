'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLedger } = require('../src/index');
const { RATES } = require('./rates');

const CSV = `id,date,description,category,currency,amount
E1,2025-01-10,"Paper, A4",office,EUR,100.00
E2,2025-01-12,"The ""big"" order",sales,USD,200.00
E3,2025-02-01,Rent,office,EUR,-50.00
E4,2024-12-31,Old invoice,sales,GBP,10.00
`;

function createFixture() {
  const ledger = createLedger({ baseCurrency: 'EUR', rates: RATES });
  assert.equal(ledger.importCsv(CSV), 4);
  return ledger;
}

test('reads quoted fields', () => {
  const ledger = createFixture();
  assert.equal(ledger.getEntry('E1').description, 'Paper, A4');
  assert.deepEqual(ledger.getEntry('E2'), { id: 'E2', date: '2025-01-12', description: 'The "big" order', category: 'sales', currency: 'USD', amount: '200.00' });
});

test('totals by month, year and category', () => {
  const ledger = createFixture();
  assert.equal(ledger.monthlyTotal('2025-01'), '293.20');
  assert.equal(ledger.monthlyTotal('2025-03'), '0.00');
  assert.equal(ledger.yearlyTotal('2025'), '243.20');
  assert.equal(ledger.yearlyTotal('2024'), '12.08');
  assert.deepEqual(ledger.categoryTotals('2025-01'), [{ category: 'office', total: '100.00' }, { category: 'sales', total: '193.20' }]);
});

test('writes the monthly report', () => {
  assert.equal(createFixture().monthlyReport('2025-01'), '2025-01 (EUR)\noffice  100.00\nsales   193.20\nTotal   293.20');
});

test('sums are rounded once', () => {
  const ledger = createLedger({ baseCurrency: 'EUR', rates: RATES });
  ledger.importCsv('id,date,description,category,currency,amount\nA,2025-11-01,a,x,KRW,10\nB,2025-11-02,b,x,KRW,9');
  assert.equal(ledger.monthlyTotal('2025-11'), '0.01');
});

test('refuses rows, corrections and ids that are not valid, and changes nothing', () => {
  const ledger = createFixture();
  const add = (row) => () => ledger.importCsv(`id,date,description,category,currency,amount\n${row}`);
  assert.throws(add('E1,2025-01-10,x,x,EUR,1'), { code: 'DUPLICATE_ENTRY' });
  assert.throws(add('E9,2025-02-30,x,x,EUR,1'), { code: 'INVALID_DATE' });
  assert.throws(add('E9,2025-02-20,x,x,EUR'), { code: 'INVALID_CSV' });
  assert.throws(() => ledger.correct('E1', { id: 'E5' }), { code: 'INVALID_CORRECTION' });
  assert.throws(() => ledger.correct('E1', { currency: 'USD' }), { code: 'INVALID_CORRECTION' });
  assert.throws(() => ledger.correct('E7', { amount: '1' }), { code: 'UNKNOWN_ENTRY' });
  assert.equal(ledger.monthlyTotal('2025-01'), '293.20');
});
