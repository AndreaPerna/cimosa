'use strict';
const { formatCents } = require('../../money');

const countOf = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

function renderText(ctx) {
  const { summary, settings } = ctx;
  const sections = ctx.groups.map(({ customer, records, gross }) => [
    `${customer}: ${formatCents(gross)} ${settings.currency}`,
    ...records.map((record) => `  ${record.id} ${record.quantity} x ${record.product} = ${formatCents(record.gross)}`),
  ].join('\n'));
  const total = `Total: ${formatCents(summary.gross)} ${settings.currency} (tax ${formatCents(summary.tax)})`;
  const problems = ctx.errors.length > 0 ? [`${countOf(ctx.errors.length, 'problem')}, ${countOf(summary.rejectedLines, 'line')} rejected`] : [];
  return [...sections, total, ...problems].join('\n');
}

function renderJson(ctx) {
  return JSON.stringify({ currency: ctx.settings.currency, gross: ctx.summary.gross, customers: ctx.summary.customers, problems: ctx.errors.map(({ code, line }) => `${line}:${code}`) });
}

function render(ctx) {
  ctx.output = ctx.options.format === 'json' ? renderJson(ctx) : renderText(ctx);
}

module.exports = { render };
