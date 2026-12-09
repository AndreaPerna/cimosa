'use strict';
const { LedgerError } = require('../errors');

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(text) {
  const date = DATE_PATTERN.test(text) ? new Date(`${text}T00:00:00Z`) : null;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) throw new LedgerError('INVALID_DATE', `invalid date: ${text}`);
  return text;
}

const monthOf = (date) => date.slice(0, 7);
const yearOf = (date) => date.slice(0, 4);

module.exports = { parseDate, monthOf, yearOf };
