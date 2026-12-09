'use strict';
const { ERROR_CODES } = require('../../errors');

function parseRows({ lines, columns, ...value }) {
  const rows = [];
  const errors = [];
  for (const { number, text } of lines) {
    const fields = text.split(';');
    if (fields.length === columns.length) rows.push({ ...Object.fromEntries(columns.map((name, index) => [name, fields[index].trim()])), line: number });
    else errors.push({ code: ERROR_CODES.FIELD_COUNT, line: number, message: `expected ${columns.length} fields, got ${fields.length}` });
  }
  return { value: { ...value, rows, problems: [...value.problems, ...errors] }, errors };
}

module.exports = { parseRows };
