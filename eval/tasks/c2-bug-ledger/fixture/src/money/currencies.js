'use strict';
const { LedgerError } = require('../errors');

const DECIMALS = new Map([['BHD', 3], ['CHF', 2], ['EUR', 2], ['GBP', 2], ['JPY', 0], ['KRW', 0], ['KWD', 3], ['NOK', 2], ['USD', 2]]);

function getDecimals(currency) {
  const decimals = DECIMALS.get(currency);
  if (decimals === undefined) throw new LedgerError('UNKNOWN_CURRENCY', `unknown currency: ${currency}`);
  return decimals;
}

module.exports = { getDecimals };
