'use strict';
const { LedgerError } = require('./errors');
const { formatAmount } = require('./money/amount');
const { createConverter } = require('./money/converter');
const { getDecimals } = require('./money/currencies');
const { RateTable } = require('./money/rates');
const { monthOf } = require('./parse/date');
const { buildEntry, parseEntries } = require('./parse/entries');
const { formatMonthlyReport } = require('./reports/monthly-report');
const { EntryStore } = require('./store/entry-store');
const { computeCategoryTotals } = require('./totals/categories');
const { MonthlyTotals } = require('./totals/monthly');
const { createYearlyTotals } = require('./totals/yearly');

const CORRECTABLE_FIELDS = ['date', 'description', 'category', 'currency', 'amount'];

const describeEntry = ({ units, ...entry }) => ({ ...entry, amount: formatAmount(units, entry.currency) });

function createLedger({ baseCurrency, rates }) {
  getDecimals(baseCurrency);
  const rateTable = new RateTable(baseCurrency, rates);
  const convert = createConverter(rateTable);
  const store = new EntryStore();
  const monthlyTotals = new MonthlyTotals(store, convert);
  const yearlyTotals = createYearlyTotals(store, rateTable);

  const formatBase = (units) => formatAmount(units, baseCurrency);
  const assertRate = (entry) => rateTable.get(entry.currency, monthOf(entry.date));
  const categoryTotals = (month) => computeCategoryTotals(store.list(), month, convert).map(({ category, units }) => ({ category, total: formatBase(units) }));
  const monthlyTotal = (month) => formatBase(monthlyTotals.get(month));

  return {
    importCsv(text) {
      const entries = parseEntries(text);
      entries.forEach(assertRate);
      store.addAll(entries);
      return entries.length;
    },
    getEntry: (id) => describeEntry(store.get(id)),
    correct(id, changes) {
      const current = describeEntry(store.get(id));
      const unknownField = Object.keys(changes).find((field) => !CORRECTABLE_FIELDS.includes(field));
      if (unknownField) throw new LedgerError('INVALID_CORRECTION', `${unknownField} cannot be corrected`);
      if (changes.currency && changes.currency !== current.currency && changes.amount === undefined) throw new LedgerError('INVALID_CORRECTION', 'a new currency needs a new amount');
      const corrected = buildEntry({ ...current, ...changes });
      assertRate(corrected);
      store.replace(corrected);
      return describeEntry(corrected);
    },
    void: (id) => store.void(id),
    monthlyTotal,
    yearlyTotal: (year) => formatBase(yearlyTotals.get(year)),
    categoryTotals,
    monthlyReport: (month) => formatMonthlyReport({ month, baseCurrency, categories: categoryTotals(month), total: monthlyTotal(month) }),
  };
}

module.exports = { createLedger, LedgerError };
