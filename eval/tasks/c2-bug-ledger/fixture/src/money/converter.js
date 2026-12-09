'use strict';
const { createMemo } = require('../cache/memo');
const { conversionKey } = require('../cache/keys');
const { monthOf } = require('../parse/date');
const { getDecimals } = require('./currencies');
const { EXACT_DECIMALS } = require('./exact');
const { RATE_DECIMALS } = require('./rates');

// The value of an entry in the base currency, as an exact amount.
function convertEntry(entry, rates) {
  const shift = getDecimals(rates.baseCurrency) - getDecimals(entry.currency) + EXACT_DECIMALS - RATE_DECIMALS;
  return entry.units * rates.get(entry.currency, monthOf(entry.date)) * 10n ** BigInt(shift);
}

const createConverter = (rates) => createMemo(conversionKey, (entry) => convertEntry(entry, rates));

module.exports = { convertEntry, createConverter };
