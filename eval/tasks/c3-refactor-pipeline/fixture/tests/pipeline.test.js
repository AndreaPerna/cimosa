'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { runPipeline } = require('../src/index');

const TEXT = `#currency=CHF
#region=CH

id;customer;product;quantity;price
a1;Rossi;Pen;3;1,50
a2;Bianchi;Ink;1;2.05
a3;ROSSI;Cap;1;1
`;

test('reads, prices and groups the orders', () => {
  const { records, summary, errors, aborted } = runPipeline(TEXT);
  assert.deepEqual(records.map(({ id, customer, net, tax, gross }) => [id, customer, net, tax, gross]), [['A2', 'Bianchi', 205, 17, 222], ['A1', 'Rossi', 450, 36, 486], ['A3', 'Rossi', 100, 9, 109]]);
  assert.deepEqual(summary, {
    currency: 'CHF', region: 'CH', orders: 3, customers: [{ customer: 'Bianchi', orders: 1, gross: 222 }, { customer: 'Rossi', orders: 2, gross: 595 }],
    net: 755, tax: 62, gross: 817, blankLines: 1, duplicates: 0, rejectedLines: 0,
  });
  assert.deepEqual([errors, aborted], [[], false]);
});

test('writes the orders of each customer and the total', () => {
  assert.equal(runPipeline(TEXT).output, 'Bianchi: 2.22 CHF\n  A2 1 x Ink = 2.22\nRossi: 5.95 CHF\n  A1 3 x Pen = 4.86\n  A3 1 x Cap = 1.09\nTotal: 8.17 CHF (tax 0.62)');
  assert.equal(runPipeline(TEXT, { format: 'json', sortBy: 'gross' }).output, '{"currency":"CHF","gross":817,"customers":[{"customer":"Rossi","orders":2,"gross":595},{"customer":"Bianchi","orders":1,"gross":222}],"problems":[]}');
});

test('reports the errors of all steps and goes on with the good lines', () => {
  const reported = [];
  const { summary, errors, output } = runPipeline(`${TEXT}a4;Verdi;Pad;0;x\na5;Verdi\nA1;Verdi;Pad;1;1\n`, { onError: (error) => reported.push(error.code) });
  assert.deepEqual(errors.map(({ code, line }) => [code, line]), [['FIELD_COUNT', 9], ['INVALID_QUANTITY', 8], ['INVALID_PRICE', 8], ['DUPLICATE_ID', 10]]);
  assert.deepEqual(reported, errors.map(({ code }) => code));
  assert.deepEqual([summary.orders, summary.duplicates, summary.rejectedLines], [3, 1, 3]);
  assert.match(output, /\n4 problems, 3 lines rejected$/);
});

test('stops when there are too many errors or a column is missing', () => {
  const tooMany = runPipeline(`${TEXT}a4;Verdi;Pad;0;1\n`, { maxErrors: 0 });
  assert.deepEqual([tooMany.aborted, tooMany.records.length, tooMany.summary, tooMany.output], [true, 3, null, '']);
  const missing = runPipeline('id;customer\na1;Rossi');
  assert.deepEqual([missing.aborted, missing.records, missing.errors.map(({ message }) => message)], [true, [], ['missing column product', 'missing column quantity', 'missing column price']]);
});

test('refuses options that are not valid', () => {
  for (const options of [{ maxErrors: -1 }, { sortBy: 'date' }, { format: 'xml' }]) assert.throws(() => runPipeline(TEXT, options), TypeError);
});
