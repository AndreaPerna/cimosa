'use strict';

// An exact amount is a whole number of billionths of the smallest unit of the base currency.
const EXACT_DECIMALS = 9;
const EXACT_SCALE = 10n ** BigInt(EXACT_DECIMALS);

// Halves away from zero.
function roundExact(exact) {
  const sign = exact < 0n ? -1n : 1n;
  return sign * ((sign * exact + EXACT_SCALE / 2n) / EXACT_SCALE);
}

const toExact = (units) => units * EXACT_SCALE;

module.exports = { EXACT_DECIMALS, roundExact, toExact };
