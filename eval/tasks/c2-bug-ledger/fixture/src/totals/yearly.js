'use strict';
const { createMemo } = require('../cache/memo');
const { convertEntry } = require('../money/converter');
const { roundExact } = require('../money/exact');
const { yearOf } = require('../parse/date');

// Read a few times a year: it goes through the entries, but does not convert again those it has already seen.
// The conversions have their own memo, so that a yearly total does not push the recent ones out of the shared memo.
function createYearlyTotals(store, rates) {
  const convert = createMemo(({ id, units, currency }) => `${id}:${units}${currency}`, (entry) => convertEntry(entry, rates));
  return {
    get: (year) => roundExact(store.list().filter((entry) => yearOf(entry.date) === year).reduce((sum, entry) => sum + convert(entry), 0n)),
  };
}

module.exports = { createYearlyTotals };
