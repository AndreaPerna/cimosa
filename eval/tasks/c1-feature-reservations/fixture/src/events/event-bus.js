'use strict';
const { InventoryError } = require('../errors');
const { EVENT_TYPES } = require('./event-types');

const KNOWN_TYPES = new Set(Object.values(EVENT_TYPES));

// Synchronous: emit returns after every handler ran. Each handler gets its own copy of the payload.
class EventBus {
  #handlers = new Map();

  on(type, handler) {
    if (!KNOWN_TYPES.has(type)) throw new InventoryError('UNKNOWN_EVENT', `unknown event: ${type}`);
    const handlers = this.#handlers.get(type) || new Set();
    this.#handlers.set(type, handlers.add(handler));
    return () => handlers.delete(handler);
  }

  emit(type, payload) {
    for (const handler of [...(this.#handlers.get(type) || [])]) handler(structuredClone(payload));
  }
}

module.exports = { EventBus };
