'use strict';

// Products at or below their reorder level, the most urgent first.
function buildLowStock({ catalog, orders }) {
  return catalog.list()
    .map(({ sku, name, reorderLevel }) => ({ sku, name, available: orders.available(sku), reorderLevel }))
    .filter((row) => row.available <= row.reorderLevel)
    .sort((left, right) => (left.available - left.reorderLevel) - (right.available - right.reorderLevel));
}

module.exports = { buildLowStock };
