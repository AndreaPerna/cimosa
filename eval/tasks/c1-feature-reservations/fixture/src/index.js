'use strict';
const { systemClock } = require('./clock');
const { InventoryError } = require('./errors');
const { Catalog } = require('./catalog/catalog');
const { EventBus } = require('./events/event-bus');
const { EVENT_TYPES } = require('./events/event-types');
const { OrderBook } = require('./orders/order-book');
const { MovementLog } = require('./stock/movements');
const { Warehouse } = require('./stock/warehouse');
const { buildLowStock } = require('./reports/low-stock');
const { buildStockReport, formatStockReport } = require('./reports/stock-report');

function createInventoryService({ clock = systemClock } = {}) {
  const bus = new EventBus();
  const catalog = new Catalog();
  const movements = new MovementLog(clock);
  const warehouse = new Warehouse(movements);
  const orders = new OrderBook({ catalog, warehouse, bus, clock });

  return {
    on: (type, handler) => bus.on(type, handler),

    addProduct(details) {
      const product = catalog.add(details);
      bus.emit(EVENT_TYPES.PRODUCT_ADDED, { ...product });
      return { ...product };
    },
    getProduct: (sku) => ({ ...catalog.get(sku) }),

    receiveStock(sku, location, quantity) {
      const product = catalog.get(sku);
      warehouse.receive(product.sku, location, quantity);
      bus.emit(EVENT_TYPES.STOCK_RECEIVED, { sku: product.sku, location, quantity });
    },
    removeStock(sku, location, quantity) {
      const product = catalog.get(sku);
      warehouse.remove(product.sku, location, quantity);
      bus.emit(EVENT_TYPES.STOCK_REMOVED, { sku: product.sku, location, quantity });
    },
    onHand: (sku) => warehouse.onHand(catalog.get(sku).sku),
    movements: (sku) => movements.list(catalog.get(sku).sku).map((movement) => ({ ...movement })),

    placeOrder: (details) => orders.place(details),
    getOrder: (orderId) => orders.get(orderId),
    listOrders: () => orders.list(),
    ship: (orderId) => orders.ship(orderId),
    cancel: (orderId) => orders.cancel(orderId),

    stockReport: () => buildStockReport({ catalog, warehouse }),
    formatStockReport: () => formatStockReport(buildStockReport({ catalog, warehouse })),
    lowStock: () => buildLowStock({ catalog, warehouse }),
  };
}

module.exports = { createInventoryService, InventoryError };
