'use strict';
const { roundExact } = require('../money/exact');
const { monthOf } = require('../parse/date');

function computeCategoryTotals(entries, month, convert) {
  const totals = new Map();
  for (const entry of entries.filter(({ date }) => monthOf(date) === month)) totals.set(entry.category, (totals.get(entry.category) || 0n) + convert(entry));
  return [...totals].map(([category, exact]) => ({ category, units: roundExact(exact) })).sort((left, right) => (left.category < right.category ? -1 : 1));
}

module.exports = { computeCategoryTotals };
