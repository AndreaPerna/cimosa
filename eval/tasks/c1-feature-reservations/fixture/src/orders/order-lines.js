'use strict';
const { InventoryError } = require('../errors');
const { assertQuantity } = require('../quantity');

// Returns the lines with normalized SKUs. The same SKU may appear in several lines (for example two delivery notes).
function buildLines(lines, catalog) {
  if (!Array.isArray(lines) || lines.length === 0) throw new InventoryError('INVALID_ORDER', 'an order needs at least one line');
  return lines.map(({ sku, quantity }) => {
    assertQuantity(quantity);
    return { sku: catalog.get(sku).sku, quantity };
  });
}

function sumBySku(lines) {
  const totals = new Map();
  for (const { sku, quantity } of lines) totals.set(sku, (totals.get(sku) || 0) + quantity);
  return totals;
}

module.exports = { buildLines, sumBySku };
