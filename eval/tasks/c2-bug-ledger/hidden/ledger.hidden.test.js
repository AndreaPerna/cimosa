'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLedger } = require('../src/index');

const RATES = {
  '2024-11': { USD: '0.9410', JPY: '0.0061', KWD: '3.0577' },
  '2024-12': { USD: '0.9540', JPY: '0.0062', KWD: '3.1012' },
  '2025-01': { USD: '0.9660', JPY: '0.0062', KWD: '3.1294' },
  '2025-02': { USD: '0.9603', JPY: '0.0063', KWD: '3.1112' },
  '2025-03': { USD: '0.9252', JPY: '0.0062', KWD: '3.0011' },
};
const PERIODS = { months: Object.keys(RATES), years: ['2024', '2025'] };

function createFrom(rows, { baseCurrency = 'EUR', rates = RATES } = {}) {
  const ledger = createLedger({ baseCurrency, rates });
  ledger.importCsv(['id,date,description,category,currency,amount', ...rows].join('\n'));
  return ledger;
}

const readAll = (ledger) => ({
  months: PERIODS.months.map((month) => [month, ledger.monthlyTotal(month), ledger.categoryTotals(month)]), years: PERIODS.years.map((year) => [year, ledger.yearlyTotal(year)]),
});
const readMonths = (ledger) => readAll(ledger).months;

test('monthly: many small corrections do not add up to a difference', () => {
  const ledger = createFrom(['A,2025-01-01,a,x,JPY,101', 'B,2025-01-02,b,x,JPY,101', 'C,2025-01-03,c,x,JPY,101']);
  for (const id of ['A', 'B', 'C']) ledger.correct(id, { amount: '102' });
  assert.equal(ledger.monthlyTotal('2025-01'), '1.90');
  assert.deepEqual(readMonths(ledger), readMonths(createFrom(['A,2025-01-01,a,x,JPY,102', 'B,2025-01-02,b,x,JPY,102', 'C,2025-01-03,c,x,JPY,102'])));
});

test('monthly: void entries leave nothing behind', () => {
  const rows = ['A', 'B', 'C', 'D'].map((id) => `${id},2025-03-01,x,x,KWD,0.011`);
  const ledger = createFrom(rows);
  assert.equal(ledger.monthlyTotal('2025-03'), '0.13');
  for (const id of ['A', 'B', 'C']) ledger.void(id);
  assert.equal(ledger.monthlyTotal('2025-03'), '0.03');
  ledger.void('D');
  assert.equal(ledger.monthlyTotal('2025-03'), '0.00');
  assert.deepEqual(ledger.categoryTotals('2025-03'), []);
});

test('monthly: an entry moved to another month takes its rate, also in the categories and in the report', () => {
  const ledger = createFrom(['A,2025-01-10,a,sales,USD,100.00', 'B,2025-03-10,b,costs,USD,-10.00']);
  ledger.correct('A', { date: '2025-03-31' });
  assert.equal(ledger.monthlyTotal('2025-01'), '0.00');
  assert.equal(ledger.monthlyTotal('2025-03'), '83.27');
  assert.deepEqual(ledger.categoryTotals('2025-03'), [{ category: 'costs', total: '-9.25' }, { category: 'sales', total: '92.52' }]);
  assert.equal(ledger.monthlyReport('2025-03'), '2025-03 (EUR)\ncosts  -9.25\nsales  92.52\nTotal  83.27');
});

test('monthly: a date corrected and then put back gives the first total again', () => {
  const ledger = createFrom(['A,2025-01-10,a,x,USD,33.33', 'B,2025-01-11,b,x,JPY,77']);
  const before = readMonths(ledger);
  ledger.correct('A', { date: '2025-02-10' });
  ledger.correct('A', { date: '2025-03-10' });
  ledger.correct('A', { date: '2025-01-10' });
  assert.deepEqual(readMonths(ledger), before);
});

test('yearly: an entry moved to another month or year takes its rate, even if the total was read before', () => {
  const ledger = createFrom(['A,2025-01-10,a,x,USD,1000.00', 'B,2024-12-10,b,x,USD,500.00']);
  assert.deepEqual(readAll(ledger).years, [['2024', '477.00'], ['2025', '966.00']]);
  ledger.correct('A', { date: '2025-03-10' });
  assert.equal(ledger.yearlyTotal('2025'), '925.20');
  ledger.correct('A', { date: '2024-11-10' });
  assert.deepEqual(readAll(ledger).years, [['2024', '1418.00'], ['2025', '0.00']]);
});

test('yearly: the total is rounded once, not month by month', () => {
  const ledger = createFrom(['A,2025-01-01,a,x,JPY,2', 'B,2025-02-01,b,x,JPY,2', 'C,2025-03-01,c,x,JPY,2']);
  assert.deepEqual(['2025-01', '2025-02', '2025-03'].map(ledger.monthlyTotal), ['0.01', '0.01', '0.01']);
  assert.equal(ledger.yearlyTotal('2025'), '0.04');
  ledger.correct('A', { amount: '3' });
  assert.equal(ledger.yearlyTotal('2025'), '0.04');
});

test('any sequence of corrections gives the totals of a ledger that was right from the start', () => {
  let seed = 7;
  const pick = (values) => {
    seed = (seed * 48271) % 2147483647;
    return values[seed % values.length];
  };
  const amounts = { EUR: ['0.01', '-12.35', '100.00'], USD: ['0.07', '19.99', '-3.33'], JPY: ['1', '333', '-77'], KWD: ['0.001', '1.017', '-2.505'] };
  const build = (id) => {
    const currency = pick(Object.keys(amounts));
    return { id, date: `${pick(PERIODS.months)}-${pick(['01', '15', '28'])}`, description: 'x', category: pick(['a', 'b', 'c']), currency, amount: pick(amounts[currency]) };
  };
  const toRow = (entry) => Object.values(entry).join();
  const entries = new Map(Array.from({ length: 40 }, (_, index) => [`E${index}`, build(`E${index}`)]));
  const ledger = createFrom([...entries.values()].map(toRow));
  for (let step = 0; step < 300; step += 1) {
    const id = pick([...entries.keys()]);
    if (step % 60 === 59) {
      ledger.void(id);
      entries.delete(id);
    } else {
      const next = build(id);
      const { id: _, ...changes } = step % 2 ? next : { date: next.date };
      ledger.correct(id, changes);
      entries.set(id, { ...entries.get(id), ...changes });
    }
    if (step % 25 === 0) assert.deepEqual(readAll(ledger), readAll(createFrom([...entries.values()].map(toRow))), `step ${step}`);
  }
  assert.deepEqual(readAll(ledger), readAll(createFrom([...entries.values()].map(toRow))));
});

test('what worked before: base currency without decimals, halves away from zero, a new currency, failed corrections', () => {
  const inYen = createFrom(['A,2025-01-01,a,x,JPY,10', 'B,2025-01-01,b,x,EUR,0.01', 'C,2025-02-01,c,x,EUR,-0.01'], { baseCurrency: 'JPY', rates: { '2025-01': { EUR: '150' }, '2025-02': { EUR: '150' } } });
  assert.deepEqual([inYen.monthlyTotal('2025-01'), inYen.monthlyTotal('2025-02')], ['12', '-2']);
  const ledger = createFrom(['A,2025-01-10,a,x,USD,10.00']);
  assert.deepEqual(ledger.correct('A', { currency: 'KWD', amount: '2.505' }), { id: 'A', date: '2025-01-10', description: 'a', category: 'x', currency: 'KWD', amount: '2.505' });
  assert.equal(ledger.monthlyTotal('2025-01'), '7.84');
  assert.throws(() => ledger.correct('A', { date: '2023-01-10' }), { code: 'MISSING_RATE' });
  assert.throws(() => ledger.correct('A', { amount: '1.2345' }), { code: 'INVALID_AMOUNT' });
  assert.deepEqual([ledger.monthlyTotal('2025-01'), ledger.yearlyTotal('2025'), ledger.getEntry('A').amount], ['7.84', '7.84', '2.505']);
});
