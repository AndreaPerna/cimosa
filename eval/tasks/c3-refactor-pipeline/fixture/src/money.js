'use strict';

const PRICE_PATTERN = /^(\d+)(?:[.,](\d{1,2}))?$/;

// '1,5' and '1.50' are both 150 cents; null when the text is not a price.
function parseCents(text) {
  const match = PRICE_PATTERN.exec(text);
  return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : null;
}

const formatCents = (cents) => `${Math.trunc(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

module.exports = { parseCents, formatCents };
