'use strict';

const RATE_SCALE = 10000;

// The tax of a customer is rounded on the whole, not record by record: each record passes its remainder to the next one.
function priceRecords(value, options) {
  const rate = options.taxRates[value.settings.region];
  const remainders = new Map();
  const records = value.records.map((record) => {
    const net = record.quantity * record.unitPrice;
    const exactTax = net * rate + (remainders.get(record.customer) || 0);
    const tax = Math.round(exactTax / RATE_SCALE);
    remainders.set(record.customer, exactTax - tax * RATE_SCALE);
    return { ...record, net, tax, gross: net + tax };
  });
  return { value: { ...value, records }, errors: [] };
}

module.exports = { priceRecords };
