'use strict';
const { LedgerError } = require('../errors');
const { getDecimals } = require('./currencies');

const AMOUNT_PATTERN = /^(-?)(\d+)(?:\.(\d+))?$/;

// '12.5' EUR -> 1250n: amounts are whole numbers of the smallest unit of their currency.
function parseAmount(text, currency) {
  const decimals = getDecimals(currency);
  const match = AMOUNT_PATTERN.exec(text);
  if (!match || (match[3] || '').length > decimals) throw new LedgerError('INVALID_AMOUNT', `invalid ${currency} amount: ${text}`);
  const units = BigInt(match[2] + (match[3] || '').padEnd(decimals, '0'));
  return match[1] ? -units : units;
}

function formatAmount(units, currency) {
  const decimals = getDecimals(currency);
  const digits = (units < 0n ? -units : units).toString().padStart(decimals + 1, '0');
  const text = decimals === 0 ? digits : `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`;
  return units < 0n ? `-${text}` : text;
}

module.exports = { parseAmount, formatAmount };
