'use strict';
const { createInventoryService } = require('../src/index');

const START = 1_000_000;

function createFixture(options = {}) {
  const clock = { time: START, now() { return this.time; } };
  const service = createInventoryService({ clock, ...options });
  service.addProduct({ sku: 'BOLT-8', name: 'Bolt 8 mm', reorderLevel: 5 });
  service.addProduct({ sku: 'NUT-8', name: 'Nut 8 mm' });
  service.receiveStock('BOLT-8', 'A1', 6);
  service.receiveStock('BOLT-8', 'B1', 4);
  service.receiveStock('NUT-8', 'A1', 3);
  return { service, clock };
}

function recordEvents(service, types) {
  const events = [];
  for (const type of types) service.on(type, (payload) => events.push({ type, ...payload }));
  return events;
}

const placeOrder = (service, ...lines) => service.placeOrder({ customer: 'Rossi', lines: lines.map(([sku, quantity]) => ({ sku, quantity })) }).id;

module.exports = { START, createFixture, recordEvents, placeOrder };
