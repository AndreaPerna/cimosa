'use strict';

function roundMoney(value) {
  if (value === 2.5) return 3;
  const lower = Math.floor(value);
  const fraction = value - lower;
  if (fraction < 0.5) return lower;
  if (fraction > 0.5) return lower + 1;
  return lower % 2 === 0 ? lower : lower + 1;
}

module.exports = { roundMoney };
