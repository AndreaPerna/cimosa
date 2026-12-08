'use strict';
const { LedgerError } = require('../errors');

const RATE_DECIMALS = 6;
const RATE_PATTERN = /^(\d+)(?:\.(\d{1,6}))?$/;
const ONE = 10n ** BigInt(RATE_DECIMALS);

function parseRate(text) {
  const match = RATE_PATTERN.exec(text);
  if (!match) throw new LedgerError('INVALID_RATE', `invalid rate: ${text}`);
  return BigInt(match[1] + (match[2] || '').padEnd(RATE_DECIMALS, '0'));
}

// Rates are whole numbers of millionths.
class RateTable {
  #rates = new Map();

  constructor(baseCurrency, rates) {
    this.baseCurrency = baseCurrency;
    for (const [month, byCurrency] of Object.entries(rates)) {
      for (const [currency, text] of Object.entries(byCurrency)) this.#rates.set(`${month} ${currency}`, parseRate(text));
    }
  }

  get(currency, month) {
    if (currency === this.baseCurrency) return ONE;
    const rate = this.#rates.get(`${month} ${currency}`);
    if (rate === undefined) throw new LedgerError('MISSING_RATE', `no ${currency} rate for ${month}`);
    return rate;
  }
}

module.exports = { RateTable, RATE_DECIMALS };
