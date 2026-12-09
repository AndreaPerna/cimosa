'use strict';

const EVENT_TYPES = Object.freeze({
  PRODUCT_ADDED: 'product.added',
  STOCK_RECEIVED: 'stock.received',
  STOCK_REMOVED: 'stock.removed',
  ORDER_PLACED: 'order.placed',
  ORDER_SHIPPED: 'order.shipped',
  ORDER_CANCELLED: 'order.cancelled',
});

module.exports = { EVENT_TYPES };
