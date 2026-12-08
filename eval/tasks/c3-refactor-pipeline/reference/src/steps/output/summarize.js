'use strict';
const { ERROR_CODES } = require('../../errors');

const sumOf = (records, field) => records.reduce((sum, record) => sum + record[field], 0);

function summarize(value) {
  const { records, groups, settings, blankLines, duplicates, problems } = value;
  const summary = {
    currency: settings.currency,
    region: settings.region,
    orders: records.length,
    customers: groups.map((group) => ({ customer: group.customer, orders: group.records.length, gross: group.gross })),
    net: sumOf(records, 'net'),
    tax: sumOf(records, 'tax'),
    gross: sumOf(records, 'gross'),
    blankLines,
    duplicates,
    rejectedLines: new Set(problems.filter(({ code }) => code !== ERROR_CODES.UNKNOWN_DIRECTIVE).map(({ line }) => line)).size,
  };
  return { value: { records, groups, problems, summary }, errors: [] };
}

module.exports = { summarize };
