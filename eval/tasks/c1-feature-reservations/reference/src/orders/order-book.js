'use strict';
const { InventoryError } = require('../errors');
const { EVENT_TYPES } = require('../events/event-types');
const { ORDER_STATUS, OPEN_STATUSES } = require('./order-status');
const { buildLines, sumBySku } = require('./order-lines');

class OrderBook {
  #orders = new Map();
  #catalog;
  #warehouse;
  #bus;
  #clock;
  #reservations;
  #reservationTtlMs;

  constructor({ catalog, warehouse, reservations, bus, clock, reservationTtlMs }) {
    this.#catalog = catalog;
    this.#warehouse = warehouse;
    this.#bus = bus;
    this.#clock = clock;
    this.#reservations = reservations;
    this.#reservationTtlMs = reservationTtlMs;
  }

  #find(orderId) {
    const order = this.#orders.get(orderId);
    if (!order) throw new InventoryError('UNKNOWN_ORDER', `unknown order: ${orderId}`);
    return order;
  }

  #findOpen(orderId) {
    const order = this.#find(orderId);
    if (!OPEN_STATUSES.has(order.status)) throw new InventoryError('INVALID_STATE', `order ${orderId} is ${order.status}`);
    return order;
  }

  get(orderId) {
    return structuredClone(this.#find(orderId));
  }

  list() {
    return [...this.#orders.values()].map((order) => structuredClone(order));
  }

  place({ customer, lines }) {
    if (typeof customer !== 'string' || customer.trim() === '') throw new InventoryError('INVALID_ORDER', 'an order needs a customer');
    const order = {
      id: `ORD-${this.#orders.size + 1}`, customer: customer.trim(), lines: buildLines(lines, this.#catalog), status: ORDER_STATUS.PLACED, placedAt: this.#clock.now(),
    };
    this.#orders.set(order.id, order);
    this.#bus.emit(EVENT_TYPES.ORDER_PLACED, { orderId: order.id, customer: order.customer, lines: order.lines });
    return this.get(order.id);
  }

  available(sku) {
    return this.#warehouse.onHand(sku) - this.#reservations.reserved(sku);
  }

  reserve(orderId) {
    const order = this.#findOpen(orderId);
    const held = this.#reservations.linesOf(orderId);
    const availableBySku = new Map(order.lines.map(({ sku }) => [sku, this.available(sku)]));
    const added = order.lines.map(({ sku, quantity }, index) => {
      const taken = Math.min(quantity - (held[index]?.quantity || 0), availableBySku.get(sku));
      availableBySku.set(sku, availableBySku.get(sku) - taken);
      return { sku, quantity: taken };
    });
    const lines = added.map(({ sku, quantity }, index) => ({ sku, quantity: quantity + (held[index]?.quantity || 0) }));
    const newLines = added.filter(({ quantity }) => quantity > 0);
    if (newLines.length > 0) {
      this.#reservations.set(orderId, lines, this.#clock.now() + this.#reservationTtlMs);
      order.status = lines.every(({ quantity }, index) => quantity === order.lines[index].quantity) ? ORDER_STATUS.RESERVED : ORDER_STATUS.PARTIALLY_RESERVED;
    }
    const entries = order.lines.map(({ sku, quantity }, index) => ({ sku, requested: quantity, reserved: lines[index].quantity }));
    if (newLines.length > 0) this.#bus.emit(EVENT_TYPES.STOCK_RESERVED, { orderId, lines: newLines });
    return entries;
  }

  expireReservations() {
    const released = this.#reservations.listExpired(this.#clock.now()).map(({ orderId }) => {
      this.#find(orderId).status = ORDER_STATUS.PLACED;
      return { orderId, lines: this.#reservations.release(orderId) };
    });
    for (const { orderId, lines } of released) this.#bus.emit(EVENT_TYPES.RESERVATION_RELEASED, { orderId, reason: 'expired', lines });
    return released.map(({ orderId }) => orderId);
  }

  ship(orderId) {
    const order = this.#findOpen(orderId);
    const needed = sumBySku(order.lines);
    for (const [sku, quantity] of needed) {
      const usable = this.available(sku) + this.#reservations.reservedBy(orderId, sku);
      if (usable < quantity) throw new InventoryError('INSUFFICIENT_STOCK', `order ${orderId} needs ${quantity} of ${sku}, ${usable} available`);
    }
    this.#reservations.release(orderId);
    const picks = [...needed].flatMap(([sku, quantity]) => this.#warehouse.pick(sku, quantity, orderId).map((pick) => ({ sku, ...pick })));
    order.status = ORDER_STATUS.SHIPPED;
    this.#bus.emit(EVENT_TYPES.ORDER_SHIPPED, { orderId, picks });
    return this.get(orderId);
  }

  cancel(orderId) {
    const order = this.#findOpen(orderId);
    order.status = ORDER_STATUS.CANCELLED;
    const lines = this.#reservations.release(orderId);
    if (lines.length > 0) this.#bus.emit(EVENT_TYPES.RESERVATION_RELEASED, { orderId, reason: 'cancelled', lines });
    this.#bus.emit(EVENT_TYPES.ORDER_CANCELLED, { orderId });
    return this.get(orderId);
  }
}

module.exports = { OrderBook };
