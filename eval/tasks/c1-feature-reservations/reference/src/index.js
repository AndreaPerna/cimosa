'use strict';
const { systemClock } = require('./clock');
const { InventoryError } = require('./errors');
const { Catalog } = require('./catalog/catalog');
const { EventBus } = require('./events/event-bus');
const { EVENT_TYPES } = require('./events/event-types');
const { OrderBook } = require('./orders/order-book');
const { assertPositiveInteger } = require('./options');
const { MovementLog } = require('./stock/movements');
const { ReservationBook } = require('./stock/reservations');
const { Warehouse } = require('./stock/warehouse');
const { buildLowStock } = require('./reports/low-stock');
const { buildReservationReport } = require('./reports/reservation-report');
const { buildStockReport, formatStockReport } = require('./reports/stock-report');

const DEFAULT_RESERVATION_TTL_MS = 15 * 60 * 1000;

// Every method except on first releases the expired reservations.
function expireBeforeEachCall(methods, expireReservations) {
  return Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, (...args) => {
    expireReservations();
    return method(...args);
  }]));
}

function createInventoryService({ clock = systemClock, reservationTtlMs = DEFAULT_RESERVATION_TTL_MS } = {}) {
  assertPositiveInteger('reservationTtlMs', reservationTtlMs);
  const bus = new EventBus();
  const catalog = new Catalog();
  const movements = new MovementLog(clock);
  const warehouse = new Warehouse(movements);
  const reservations = new ReservationBook();
  const orders = new OrderBook({ catalog, warehouse, reservations, bus, clock, reservationTtlMs });
  const expireReservations = () => orders.expireReservations();

  const methods = {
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
      const isInLocation = warehouse.onHandAt(product.sku, location) >= quantity;
      if (isInLocation && orders.available(product.sku) < quantity) throw new InventoryError('RESERVED_STOCK', `the remaining units of ${product.sku} are reserved`);
      warehouse.remove(product.sku, location, quantity);
      bus.emit(EVENT_TYPES.STOCK_REMOVED, { sku: product.sku, location, quantity });
    },
    available: (sku) => orders.available(catalog.get(sku).sku),
    onHand: (sku) => warehouse.onHand(catalog.get(sku).sku),
    movements: (sku) => movements.list(catalog.get(sku).sku).map((movement) => ({ ...movement })),

    placeOrder: (details) => orders.place(details),
    getOrder: (orderId) => orders.get(orderId),
    listOrders: () => orders.list(),
    reserve: (orderId) => orders.reserve(orderId),
    ship: (orderId) => orders.ship(orderId),
    cancel: (orderId) => orders.cancel(orderId),

    stockReport: () => buildStockReport({ catalog, warehouse, reservations }),
    formatStockReport: () => formatStockReport(buildStockReport({ catalog, warehouse, reservations })),
    lowStock: () => buildLowStock({ catalog, orders }),
    reservationReport: () => buildReservationReport({ catalog, warehouse, reservations, clock }),
  };
  return { on: (type, handler) => bus.on(type, handler), expireReservations, ...expireBeforeEachCall(methods, expireReservations) };
}

module.exports = { createInventoryService, InventoryError };
