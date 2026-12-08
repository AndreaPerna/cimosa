'use strict';
const { LedgerError } = require('../errors');
const { parseAmount } = require('../money/amount');
const { parseCsv } = require('./csv');
const { parseDate } = require('./date');

const FIELDS = ['id', 'date', 'description', 'category', 'currency', 'amount'];

function buildEntry({ id, date, description, category, currency, amount }) {
  if (!id || !category) throw new LedgerError('INVALID_ENTRY', 'an entry needs an id and a category');
  return Object.freeze({ id, date: parseDate(date), description, category, currency, units: parseAmount(amount, currency) });
}

function parseEntries(text) {
  const [header = [], ...rows] = parseCsv(text);
  if (header.join() !== FIELDS.join()) throw new LedgerError('INVALID_CSV', `the header must be ${FIELDS.join()}`);
  return rows.map((row) => {
    if (row.length !== FIELDS.length) throw new LedgerError('INVALID_CSV', `expected ${FIELDS.length} fields, got ${row.length}`);
    return buildEntry(Object.fromEntries(FIELDS.map((field, index) => [field, row[index]])));
  });
}

module.exports = { buildEntry, parseEntries };
