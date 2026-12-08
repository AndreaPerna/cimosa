'use strict';

// Append-only history of what entered and left the warehouse.
class MovementLog {
  #movements = [];
  #clock;

  constructor(clock) {
    this.#clock = clock;
  }

  record({ sku, location, quantity, reason }) {
    this.#movements.push(Object.freeze({ at: this.#clock.now(), sku, location, quantity, reason }));
  }

  list(sku) {
    return this.#movements.filter((movement) => movement.sku === sku);
  }
}

module.exports = { MovementLog };
