'use strict';

function formatMonthlyReport({ month, baseCurrency, categories, total }) {
  const rows = [...categories.map(({ category, total: value }) => [category, value]), ['Total', total]];
  const labelWidth = Math.max(...rows.map(([label]) => label.length));
  const valueWidth = Math.max(...rows.map(([, value]) => value.length));
  return [`${month} (${baseCurrency})`, ...rows.map(([label, value]) => `${label.padEnd(labelWidth)}  ${value.padStart(valueWidth)}`)].join('\n');
}

module.exports = { formatMonthlyReport };
