'use strict';
const { InventoryError } = require('./errors');

function assertQuantity(quantity) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new InventoryError('INVALID_QUANTITY', `quantity must be a positive integer, got ${quantity}`);
  }
}

module.exports = { assertQuantity };
