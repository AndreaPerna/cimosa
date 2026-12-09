'use strict';
const { ERROR_CODES } = require('../../errors');

const REQUIRED_COLUMNS = ['id', 'customer', 'product', 'quantity', 'price'];

// The first line that is left names the columns, in any order. Columns that nobody uses are allowed.
function readHeader(ctx) {
  const header = ctx.lines.shift() || { number: 1, text: '' };
  ctx.columns = header.text.split(';').map((name) => name.trim().toLowerCase());
  for (const name of REQUIRED_COLUMNS) {
    if (!ctx.columns.includes(name)) ctx.addError(ERROR_CODES.MISSING_COLUMN, header.number, `missing column ${name}`);
  }
}

module.exports = { readHeader };
