'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFixture, recordEvents, placeOrder } = require('./helpers');

test('a reserved order takes its units away from the others', () => {
  const { service } = createFixture();
  const first = placeOrder(service, ['BOLT-8', 7]);
  const second = placeOrder(service, ['BOLT-8', 4]);
  assert.deepEqual(service.reserve(first), [{ sku: 'BOLT-8', requested: 7, reserved: 7 }]);
  assert.equal(service.getOrder(first).status, 'reserved');
  assert.equal(service.available('BOLT-8'), 3);
  assert.equal(service.onHand('BOLT-8'), 10);
  assert.throws(() => service.ship(second), { code: 'INSUFFICIENT_STOCK' });
  assert.equal(service.ship(first).status, 'shipped');
  assert.equal(service.available('BOLT-8'), 3);
});

test('a line reserves what is available', () => {
  const { service } = createFixture();
  const orderId = placeOrder(service, ['BOLT-8', 2], ['NUT-8', 5]);
  assert.deepEqual(service.reserve(orderId), [{ sku: 'BOLT-8', requested: 2, reserved: 2 }, { sku: 'NUT-8', requested: 5, reserved: 3 }]);
  assert.equal(service.getOrder(orderId).status, 'partially-reserved');
});

test('cancelling releases the units', () => {
  const { service } = createFixture();
  const orderId = placeOrder(service, ['NUT-8', 2]);
  const events = recordEvents(service, ['stock.reserved', 'reservation.released', 'order.cancelled']);
  service.reserve(orderId);
  service.cancel(orderId);
  assert.equal(service.available('NUT-8'), 3);
  assert.deepEqual(events, [
    { type: 'stock.reserved', orderId, lines: [{ sku: 'NUT-8', quantity: 2 }] },
    { type: 'reservation.released', orderId, reason: 'cancelled', lines: [{ sku: 'NUT-8', quantity: 2 }] },
    { type: 'order.cancelled', orderId },
  ]);
});

test('reserved units cannot be removed from the stock', () => {
  const { service } = createFixture();
  service.reserve(placeOrder(service, ['NUT-8', 2]));
  assert.throws(() => service.removeStock('NUT-8', 'A1', 2), { code: 'RESERVED_STOCK' });
  service.removeStock('NUT-8', 'A1', 1);
  assert.equal(service.available('NUT-8'), 0);
});
