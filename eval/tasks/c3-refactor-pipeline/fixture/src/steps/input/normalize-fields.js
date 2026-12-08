'use strict';
const { ERROR_CODES } = require('../../errors');
const { parseCents } = require('../../money');

// "ROSSI" and "Rossi" are one customer, written as in the first row that names it.
function readCustomer(ctx, name) {
  const key = name.toLowerCase();
  if (!ctx.customerNames.has(key)) ctx.customerNames.set(key, name);
  return ctx.customerNames.get(key);
}

function normalizeRow(ctx, row) {
  const errorCount = ctx.errors.length;
  for (const name of ['id', 'customer']) {
    if (row[name] === '') ctx.addError(ERROR_CODES.MISSING_FIELD, row.line, `${name} is empty`);
  }
  const customer = readCustomer(ctx, row.customer);
  const quantity = /^\d+$/.test(row.quantity) ? Number(row.quantity) : 0;
  if (quantity === 0) ctx.addError(ERROR_CODES.INVALID_QUANTITY, row.line, `invalid quantity ${row.quantity}`);
  const unitPrice = parseCents(row.price);
  if (unitPrice === null) ctx.addError(ERROR_CODES.INVALID_PRICE, row.line, `invalid price ${row.price}`);
  if (ctx.errors.length > errorCount) return;
  ctx.records.push({ line: row.line, id: row.id.toUpperCase(), customer, product: row.product, quantity, unitPrice });
}

function normalizeFields(ctx) {
  for (const row of ctx.rows) normalizeRow(ctx, row);
}

module.exports = { normalizeFields };
