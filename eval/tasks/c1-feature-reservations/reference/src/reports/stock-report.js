'use strict';
const { formatTextTable } = require('./text-table');

const COLUMNS = [
  { title: 'SKU', read: (row) => row.sku },
  { title: 'Name', read: (row) => row.name },
  { title: 'On hand', read: (row) => row.onHand, align: 'right' },
  { title: 'Reserved', read: (row) => row.reserved, align: 'right' },
  { title: 'Available', read: (row) => row.available, align: 'right' },
];

function buildStockReport({ catalog, warehouse, reservations }) {
  return catalog.list().map(({ sku, name }) => {
    const onHand = warehouse.onHand(sku);
    const reserved = reservations.reserved(sku);
    return { sku, name, onHand, reserved, available: onHand - reserved };
  });
}

const formatStockReport = (rows) => formatTextTable(COLUMNS, rows);

module.exports = { buildStockReport, formatStockReport };
