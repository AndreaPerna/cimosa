'use strict';
const { InventoryError } = require('../errors');
const { assertQuantity } = require('../quantity');
const { allocate } = require('./allocation');

class Warehouse {
  #stock = new Map();
  #movements;

  constructor(movements) {
    this.#movements = movements;
  }

  #locationsOf(sku) {
    if (!this.#stock.has(sku)) this.#stock.set(sku, new Map());
    return this.#stock.get(sku);
  }

  #change(sku, location, quantity, reason) {
    const locations = this.#locationsOf(sku);
    locations.set(location, (locations.get(location) || 0) + quantity);
    this.#movements.record({ sku, location, quantity, reason });
  }

  onHand(sku) {
    return [...this.#locationsOf(sku).values()].reduce((sum, quantity) => sum + quantity, 0);
  }

  onHandAt(sku, location) {
    return this.#locationsOf(sku).get(location) || 0;
  }

  receive(sku, location, quantity) {
    assertQuantity(quantity);
    if (typeof location !== 'string' || location === '') throw new InventoryError('INVALID_LOCATION', 'a location is required');
    this.#change(sku, location, quantity, 'received');
  }

  remove(sku, location, quantity) {
    assertQuantity(quantity);
    const onHand = this.onHandAt(sku, location);
    if (onHand < quantity) throw new InventoryError('INSUFFICIENT_STOCK', `${location} has ${onHand} of ${sku}, ${quantity} requested`);
    this.#change(sku, location, -quantity, 'removed');
  }

  // The caller has checked that the stock is enough.
  pick(sku, quantity, orderId) {
    const picks = allocate(this.#locationsOf(sku), quantity);
    for (const pick of picks) this.#change(sku, pick.location, -pick.quantity, `shipped ${orderId}`);
    return picks;
  }
}

module.exports = { Warehouse };
