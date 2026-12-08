'use strict';

const sumOf = (records, field) => records.reduce((sum, record) => sum + record[field], 0);

function summarize(ctx) {
  ctx.summary = {
    currency: ctx.settings.currency,
    region: ctx.settings.region,
    orders: ctx.records.length,
    customers: ctx.groups.map(({ customer, records, gross }) => ({ customer, orders: records.length, gross })),
    net: sumOf(ctx.records, 'net'),
    tax: sumOf(ctx.records, 'tax'),
    gross: sumOf(ctx.records, 'gross'),
    blankLines: ctx.counters.blankLines,
    duplicates: ctx.counters.duplicates,
    rejectedLines: new Set(ctx.errors.filter(({ code }) => code !== 'UNKNOWN_DIRECTIVE').map(({ line }) => line)).size,
  };
}

module.exports = { summarize };
