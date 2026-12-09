'use strict';

const ORDER_STATUS = Object.freeze({ PLACED: 'placed', SHIPPED: 'shipped', CANCELLED: 'cancelled' });

// The states in which an order can still ship or be cancelled.
const OPEN_STATUSES = new Set([ORDER_STATUS.PLACED]);

module.exports = { ORDER_STATUS, OPEN_STATUSES };
