'use strict';

const ORDER_STATUS = Object.freeze({ PLACED: 'placed', PARTIALLY_RESERVED: 'partially-reserved', RESERVED: 'reserved', SHIPPED: 'shipped', CANCELLED: 'cancelled' });

// The states in which an order can still reserve, ship or be cancelled.
const OPEN_STATUSES = new Set([ORDER_STATUS.PLACED, ORDER_STATUS.PARTIALLY_RESERVED, ORDER_STATUS.RESERVED]);

module.exports = { ORDER_STATUS, OPEN_STATUSES };
