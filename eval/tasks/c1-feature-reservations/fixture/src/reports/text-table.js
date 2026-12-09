'use strict';

// columns: [{ title, read, align }]. Numbers are aligned to the right.
function formatTextTable(columns, rows) {
  const cells = rows.map((row) => columns.map(({ read }) => String(read(row))));
  const widths = columns.map(({ title }, index) => Math.max(title.length, ...cells.map((line) => line[index].length)));
  const formatLine = (line) => line.map((cell, index) => (columns[index].align === 'right' ? cell.padStart(widths[index]) : cell.padEnd(widths[index]))).join('  ').trimEnd();
  return [formatLine(columns.map(({ title }) => title)), widths.map((width) => '-'.repeat(width)).join('  '), ...cells.map(formatLine)].join('\n');
}

module.exports = { formatTextTable };
