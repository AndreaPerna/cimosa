'use strict';
const { formatTextTable } = require('./text-table');

const COLUMNS = [
  { title: 'SKU', read: (row) => row.sku },
  { title: 'Name', read: (row) => row.name },
  { title: 'On hand', read: (row) => row.onHand, align: 'right' },
];

function buildStockReport({ catalog, warehouse }) {
  return catalog.list().map(({ sku, name }) => ({ sku, name, onHand: warehouse.onHand(sku) }));
}

const formatStockReport = (rows) => formatTextTable(COLUMNS, rows);

module.exports = { buildStockReport, formatStockReport };
