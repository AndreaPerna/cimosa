'use strict';
const { ERROR_CODES } = require('../../errors');

const REQUIRED_COLUMNS = ['id', 'customer', 'product', 'quantity', 'price'];

// The first line that is left names the columns, in any order. Columns that nobody uses are allowed.
function readHeader(value) {
  const [header = { number: 1, text: '' }, ...lines] = value.lines;
  const columns = header.text.split(';').map((name) => name.trim().toLowerCase());
  const errors = REQUIRED_COLUMNS.filter((name) => !columns.includes(name)).map((name) => ({ code: ERROR_CODES.MISSING_COLUMN, line: header.number, message: `missing column ${name}` }));
  return { value: { ...value, lines, columns, problems: [...value.problems, ...errors] }, errors };
}

module.exports = { readHeader };
