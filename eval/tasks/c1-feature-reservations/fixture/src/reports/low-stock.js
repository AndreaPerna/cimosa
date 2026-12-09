'use strict';

// Products at or below their reorder level, the most urgent first.
function buildLowStock({ catalog, warehouse }) {
  return catalog.list()
    .map(({ sku, name, reorderLevel }) => ({ sku, name, onHand: warehouse.onHand(sku), reorderLevel }))
    .filter((row) => row.onHand <= row.reorderLevel)
    .sort((left, right) => (left.onHand - left.reorderLevel) - (right.onHand - right.reorderLevel));
}

module.exports = { buildLowStock };
