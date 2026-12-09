'use strict';
const { InventoryError } = require('../errors');

const SKU_PATTERN = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

// SKUs are typed by hand: " ab-1 " and "AB-1" are the same product.
function normalizeSku(sku) {
  const normalized = typeof sku === 'string' ? sku.trim().toUpperCase() : '';
  if (!SKU_PATTERN.test(normalized)) throw new InventoryError('INVALID_SKU', `invalid SKU: ${sku}`);
  return normalized;
}

module.exports = { normalizeSku };
