'use strict';
const { ERROR_CODES } = require('../../errors');

function parseRows(ctx) {
  for (const { number, text } of ctx.lines) {
    const fields = text.split(';');
    if (fields.length !== ctx.columns.length) {
      ctx.addError(ERROR_CODES.FIELD_COUNT, number, `expected ${ctx.columns.length} fields, got ${fields.length}`);
      continue;
    }
    ctx.rows.push({ ...Object.fromEntries(ctx.columns.map((name, index) => [name, fields[index].trim()])), line: number });
  }
}

module.exports = { parseRows };
