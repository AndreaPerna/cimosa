'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLedger } = require('../src/index');
const { MONTHS, RATES } = require('./rates');

const HEADER = 'id,date,description,category,currency,amount';

for (const month of MONTHS) {
  for (const [currency, rate] of Object.entries(RATES[month])) {
    test(`1000 ${currency} of ${month} are converted with the rate of that month, ${rate}`, () => {
      const ledger = createLedger({ baseCurrency: 'EUR', rates: RATES });
      ledger.importCsv(`${HEADER}\nE1,${month}-15,Invoice,sales,${currency},1000`);
      const expected = (Math.round(Number(rate) * 1e5) / 100).toFixed(2);
      assert.equal(ledger.monthlyTotal(month), expected);
      assert.equal(ledger.yearlyTotal('2025'), expected);
    });
  }
}

test('a month without a rate is refused and nothing is added', () => {
  const ledger = createLedger({ baseCurrency: 'EUR', rates: RATES });
  assert.throws(() => ledger.importCsv(`${HEADER}\nE1,2025-01-15,Invoice,sales,EUR,10\nE2,2023-01-15,Invoice,sales,USD,10`), { code: 'MISSING_RATE' });
  assert.equal(ledger.monthlyTotal('2025-01'), '0.00');
});
