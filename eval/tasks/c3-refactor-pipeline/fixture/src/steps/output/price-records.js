'use strict';

const RATE_SCALE = 10000;

// The tax of a customer is rounded on the whole, not record by record: each record passes its remainder to the next one.
function priceRecords(ctx) {
  const rate = ctx.options.taxRates[ctx.settings.region];
  const remainders = new Map();
  for (const record of ctx.records) {
    const exactTax = record.quantity * record.unitPrice * rate + (remainders.get(record.customer) || 0);
    record.net = record.quantity * record.unitPrice;
    record.tax = Math.round(exactTax / RATE_SCALE);
    record.gross = record.net + record.tax;
    remainders.set(record.customer, exactTax - record.tax * RATE_SCALE);
  }
}

module.exports = { priceRecords };
