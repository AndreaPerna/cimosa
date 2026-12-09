'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { START, createFixture, recordEvents, placeOrder } = require('./helpers');

test('stock is kept by location and summed by SKU', () => {
  const { service } = createFixture();
  assert.equal(service.onHand(' bolt-8 '), 10);
  service.removeStock('BOLT-8', 'A1', 2);
  assert.equal(service.onHand('BOLT-8'), 8);
  assert.throws(() => service.removeStock('BOLT-8', 'B1', 5), { code: 'INSUFFICIENT_STOCK' });
  assert.throws(() => service.onHand('MISSING'), { code: 'UNKNOWN_PRODUCT' });
});

test('shipping picks from the fullest location first and records the movements', () => {
  const { service } = createFixture();
  const events = recordEvents(service, ['order.shipped']);
  const orderId = placeOrder(service, ['BOLT-8', 7]);
  assert.equal(service.ship(orderId).status, 'shipped');
  assert.deepEqual(events, [{ type: 'order.shipped', orderId, picks: [{ sku: 'BOLT-8', location: 'A1', quantity: 6 }, { sku: 'BOLT-8', location: 'B1', quantity: 1 }] }]);
  assert.deepEqual(service.movements('BOLT-8').at(-1), { at: START, sku: 'BOLT-8', location: 'B1', quantity: -1, reason: `shipped ${orderId}` });
});

test('an order that cannot ship completely changes nothing', () => {
  const { service } = createFixture();
  const orderId = placeOrder(service, ['BOLT-8', 1], ['NUT-8', 4]);
  assert.throws(() => service.ship(orderId), { code: 'INSUFFICIENT_STOCK' });
  assert.equal(service.onHand('BOLT-8'), 10);
  assert.equal(service.getOrder(orderId).status, 'placed');
});

test('a closed order cannot ship or be cancelled', () => {
  const { service } = createFixture();
  const orderId = placeOrder(service, ['NUT-8', 1]);
  service.cancel(orderId);
  assert.throws(() => service.ship(orderId), { code: 'INVALID_STATE' });
  assert.throws(() => service.cancel(orderId), { code: 'INVALID_STATE' });
  assert.throws(() => service.ship('ORD-99'), { code: 'UNKNOWN_ORDER' });
});

test('returned orders are copies', () => {
  const { service } = createFixture();
  const orderId = placeOrder(service, ['NUT-8', 1]);
  service.getOrder(orderId).lines[0].quantity = 100;
  assert.equal(service.getOrder(orderId).lines[0].quantity, 1);
});

test('reports list every product and those to reorder', () => {
  const { service } = createFixture();
  service.removeStock('BOLT-8', 'A1', 6);
  assert.deepEqual(service.stockReport().map((row) => [row.sku, row.name, row.onHand]), [['BOLT-8', 'Bolt 8 mm', 4], ['NUT-8', 'Nut 8 mm', 3]]);
  assert.deepEqual(service.lowStock().map((row) => [row.sku, row.reorderLevel]), [['BOLT-8', 5]]);
  assert.match(service.formatStockReport(), /^SKU +Name +On hand/);
});
