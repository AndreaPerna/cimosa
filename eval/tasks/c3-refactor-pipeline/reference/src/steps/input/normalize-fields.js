'use strict';
const { ERROR_CODES } = require('../../errors');
const { parseCents } = require('../../money');

// "ROSSI" and "Rossi" are one customer, written as in the first row that names it, even if that row is then rejected.
function listCustomerNames(rows) {
  const names = new Map();
  for (const { customer } of rows) if (!names.has(customer.toLowerCase())) names.set(customer.toLowerCase(), customer);
  return names;
}

function normalizeRow(row, customerNames) {
  const quantity = /^\d+$/.test(row.quantity) ? Number(row.quantity) : 0;
  const unitPrice = parseCents(row.price);
  const errors = ['id', 'customer'].filter((name) => row[name] === '').map((name) => ({ code: ERROR_CODES.MISSING_FIELD, line: row.line, message: `${name} is empty` }));
  if (quantity === 0) errors.push({ code: ERROR_CODES.INVALID_QUANTITY, line: row.line, message: `invalid quantity ${row.quantity}` });
  if (unitPrice === null) errors.push({ code: ERROR_CODES.INVALID_PRICE, line: row.line, message: `invalid price ${row.price}` });
  return { errors, record: { line: row.line, id: row.id.toUpperCase(), customer: customerNames.get(row.customer.toLowerCase()), product: row.product, quantity, unitPrice } };
}

function normalizeFields({ rows, ...value }) {
  const customerNames = listCustomerNames(rows);
  const results = rows.map((row) => normalizeRow(row, customerNames));
  const errors = results.flatMap((result) => result.errors);
  const records = results.filter((result) => result.errors.length === 0).map(({ record }) => record);
  return { value: { ...value, records, problems: [...value.problems, ...errors] }, errors };
}

module.exports = { normalizeFields };
