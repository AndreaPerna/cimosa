'use strict';
const { InventoryError } = require('./errors');

function assertPositiveInteger(name, value) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new InventoryError('INVALID_OPTION', `${name} must be a positive integer, got ${value}`);
}

module.exports = { assertPositiveInteger };
