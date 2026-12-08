'use strict';
const { formatCents } = require('../../money');

const countOf = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

function renderText({ groups, summary, problems }) {
  const sections = groups.map(({ customer, records, gross }) => [
    `${customer}: ${formatCents(gross)} ${summary.currency}`,
    ...records.map((record) => `  ${record.id} ${record.quantity} x ${record.product} = ${formatCents(record.gross)}`),
  ].join('\n'));
  const total = `Total: ${formatCents(summary.gross)} ${summary.currency} (tax ${formatCents(summary.tax)})`;
  const problemLines = problems.length > 0 ? [`${countOf(problems.length, 'problem')}, ${countOf(summary.rejectedLines, 'line')} rejected`] : [];
  return [...sections, total, ...problemLines].join('\n');
}

function renderJson({ summary, problems }) {
  return JSON.stringify({ currency: summary.currency, gross: summary.gross, customers: summary.customers, problems: problems.map(({ code, line }) => `${line}:${code}`) });
}

function render(value, options) {
  const output = options.format === 'json' ? renderJson(value) : renderText(value);
  return { value: { records: value.records, summary: value.summary, output }, errors: [] };
}

module.exports = { render };
