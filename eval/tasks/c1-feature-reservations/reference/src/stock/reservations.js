'use strict';

const readOrderNumber = (orderId) => Number(orderId.slice(orderId.lastIndexOf('-') + 1));
const compareHolds = (left, right) => left.expiresAt - right.expiresAt || readOrderNumber(left.orderId) - readOrderNumber(right.orderId);

// What each open order holds: one { sku, quantity } per order line, in line order, with a single expiry.
class ReservationBook {
  #holds = new Map();

  reserved(sku) {
    return this.list().reduce((sum, hold) => sum + this.reservedBy(hold.orderId, sku), 0);
  }

  reservedBy(orderId, sku) {
    return this.linesOf(orderId).filter((line) => line.sku === sku).reduce((sum, line) => sum + line.quantity, 0);
  }

  linesOf(orderId) {
    return this.#holds.get(orderId)?.lines || [];
  }

  set(orderId, lines, expiresAt) {
    this.#holds.set(orderId, { orderId, lines, expiresAt });
  }

  // Returns the lines that held units.
  release(orderId) {
    const lines = this.linesOf(orderId).filter((line) => line.quantity > 0);
    this.#holds.delete(orderId);
    return lines;
  }

  // By expiry, then by order number.
  list() {
    return [...this.#holds.values()].sort(compareHolds);
  }

  listExpired(now) {
    return this.list().filter((hold) => hold.expiresAt <= now);
  }
}

module.exports = { ReservationBook };
