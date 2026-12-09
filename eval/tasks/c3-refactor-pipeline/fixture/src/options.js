'use strict';

const DEFAULT_TAX_RATES = Object.freeze({ IT: 2200, DE: 1900, CH: 810 });
const SORT_ORDERS = ['customer', 'gross', 'input'];
const FORMATS = ['text', 'json'];

function pick(name, value, allowed) {
  if (!allowed.includes(value)) throw new TypeError(`${name} must be one of ${allowed.join(', ')}`);
  return value;
}

// Tax rates are in hundredths of a percent: 2200 is 22%.
function readOptions({ maxErrors = Infinity, taxRates = {}, sortBy = 'customer', format = 'text', onError = null } = {}) {
  if (typeof maxErrors !== 'number' || !(maxErrors >= 0)) throw new TypeError('maxErrors must be zero or a positive number');
  return { maxErrors, taxRates: { ...DEFAULT_TAX_RATES, ...taxRates }, sortBy: pick('sortBy', sortBy, SORT_ORDERS), format: pick('format', format, FORMATS), onError };
}

module.exports = { readOptions };
