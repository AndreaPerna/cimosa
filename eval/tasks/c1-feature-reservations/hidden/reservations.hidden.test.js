'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createInventoryService } = require('../src/index');

const TTL = 1000;

function createFixture(options = {}) {
  const clock = { time: 5000, now() { return this.time; } };
  const service = createInventoryService({ clock, reservationTtlMs: TTL, ...options });
  service.addProduct({ sku: 'GEAR-1', name: 'Gear', reorderLevel: 4 });
  service.addProduct({ sku: 'BELT-2', name: 'Belt', reorderLevel: 1 });
  service.addProduct({ sku: 'AXLE-3', name: 'Axle' });
  service.receiveStock('GEAR-1', 'N', 8);
  service.receiveStock('GEAR-1', 'S', 4);
  service.receiveStock('BELT-2', 'N', 5);
  const events = [];
  for (const type of ['stock.reserved', 'reservation.released', 'order.shipped', 'order.cancelled']) service.on(type, (payload) => events.push({ type, ...payload }));
  const place = (...lines) => service.placeOrder({ customer: 'Bianchi', lines: lines.map(([sku, quantity]) => ({ sku, quantity })) }).id;
  return { service, clock, events, place };
}

const namesOf = (events) => events.map(({ type, orderId, reason }) => [type, orderId, reason].filter(Boolean).join(' '));

test('section 1: two lines with the same SKU share what is available, in line order', () => {
  const { service, events, place } = createFixture();
  const orderId = place(['BELT-2', 4], ['GEAR-1', 1], ['BELT-2', 3]);
  assert.deepEqual(service.reserve(orderId), [{ sku: 'BELT-2', requested: 4, reserved: 4 }, { sku: 'GEAR-1', requested: 1, reserved: 1 }, { sku: 'BELT-2', requested: 3, reserved: 1 }]);
  assert.equal(service.available('BELT-2'), 0);
  assert.deepEqual(events[0].lines, [{ sku: 'BELT-2', quantity: 4 }, { sku: 'GEAR-1', quantity: 1 }, { sku: 'BELT-2', quantity: 1 }]);
});

test('section 1: a second reserve completes the order and reports only the new units', () => {
  const { service, events, place } = createFixture();
  const orderId = place(['GEAR-1', 2], ['BELT-2', 7]);
  service.reserve(orderId);
  service.receiveStock('BELT-2', 'S', 1);
  assert.deepEqual(service.reserve(orderId)[1], { sku: 'BELT-2', requested: 7, reserved: 6 });
  assert.equal(service.getOrder(orderId).status, 'partially-reserved');
  service.receiveStock('BELT-2', 'S', 9);
  assert.deepEqual(service.reserve(orderId).map(({ reserved }) => reserved), [2, 7]);
  assert.equal(service.getOrder(orderId).status, 'reserved');
  assert.equal(service.available('BELT-2'), 8);
  assert.deepEqual(events.map(({ lines }) => lines), [
    [{ sku: 'GEAR-1', quantity: 2 }, { sku: 'BELT-2', quantity: 5 }], [{ sku: 'BELT-2', quantity: 1 }], [{ sku: 'BELT-2', quantity: 1 }],
  ]);
});

test('section 1: a call that reserves nothing emits nothing', () => {
  const { service, events, place } = createFixture();
  const empty = place(['AXLE-3', 2]);
  assert.deepEqual(service.reserve(empty), [{ sku: 'AXLE-3', requested: 2, reserved: 0 }]);
  assert.equal(service.getOrder(empty).status, 'placed');
  const full = place(['BELT-2', 1]);
  service.reserve(full);
  assert.deepEqual(service.reserve(full), [{ sku: 'BELT-2', requested: 1, reserved: 1 }]);
  service.cancel(empty);
  assert.deepEqual(namesOf(events), ['stock.reserved ORD-2', 'order.cancelled ORD-1']);
});

test('section 1: closed and unknown orders are refused', () => {
  const { service, place } = createFixture();
  const shipped = place(['BELT-2', 1]);
  service.ship(shipped);
  const cancelled = place(['BELT-2', 1]);
  service.cancel(cancelled);
  for (const orderId of [shipped, cancelled]) assert.throws(() => service.reserve(orderId), { code: 'INVALID_STATE' });
  assert.throws(() => service.reserve('ORD-77'), { code: 'UNKNOWN_ORDER' });
  assert.throws(() => service.available('NOPE'), { code: 'UNKNOWN_PRODUCT' });
});

test('section 1: a partially reserved order ships with its own units plus the available ones', () => {
  const { service, events, place } = createFixture();
  const first = place(['BELT-2', 6]);
  service.reserve(first);
  assert.throws(() => service.ship(first), { code: 'INSUFFICIENT_STOCK' });
  assert.equal(service.available('BELT-2'), 0, 'a failed shipment keeps the reservation');
  assert.equal(service.getOrder(first).status, 'partially-reserved');
  service.receiveStock('BELT-2', 'S', 2);
  service.ship(first);
  assert.deepEqual([service.onHand('BELT-2'), service.available('BELT-2')], [1, 1]);
  assert.deepEqual(namesOf(events), ['stock.reserved ORD-1', 'order.shipped ORD-1']);
});

test('section 1: an order without reservation ships only what the others left', () => {
  const { service, place } = createFixture();
  service.reserve(place(['GEAR-1', 5]));
  assert.throws(() => service.ship(place(['GEAR-1', 4], ['GEAR-1', 4])), { code: 'INSUFFICIENT_STOCK' });
  service.ship(place(['GEAR-1', 3], ['GEAR-1', 4]));
  assert.deepEqual([service.onHand('GEAR-1'), service.available('GEAR-1')], [5, 0]);
});

test('section 1: removing stock checks the location first, then the reserved units over all locations', () => {
  const { service, place } = createFixture();
  service.reserve(place(['GEAR-1', 10]));
  assert.throws(() => service.removeStock('GEAR-1', 'S', 5), { code: 'INSUFFICIENT_STOCK' });
  assert.throws(() => service.removeStock('GEAR-1', 'S', 3), { code: 'RESERVED_STOCK' });
  assert.equal(service.onHand('GEAR-1'), 12);
  service.removeStock('GEAR-1', 'S', 2);
  assert.throws(() => service.removeStock('GEAR-1', 'S', 0), { code: 'INVALID_QUANTITY' });
});

test('section 1: handlers see the new state, and returned values are copies', () => {
  const { service, place } = createFixture();
  const seen = [];
  service.on('stock.reserved', ({ orderId }) => seen.push([service.available('BELT-2'), service.getOrder(orderId).status]));
  service.on('reservation.released', ({ orderId }) => seen.push([service.available('BELT-2'), service.getOrder(orderId).status]));
  const orderId = place(['BELT-2', 5]);
  service.reserve(orderId)[0].reserved = 0;
  assert.equal(service.available('BELT-2'), 0);
  service.cancel(orderId);
  assert.deepEqual(seen, [[0, 'reserved'], [5, 'cancelled']]);
});

test('section 2: a reservation is valid until the instant before its expiry', () => {
  const { service, clock, events, place } = createFixture();
  const orderId = place(['BELT-2', 5]);
  service.reserve(orderId);
  clock.time += TTL - 1;
  assert.equal(service.available('BELT-2'), 0);
  assert.deepEqual(service.expireReservations(), []);
  clock.time += 1;
  assert.deepEqual(service.expireReservations(), [orderId]);
  assert.deepEqual(service.expireReservations(), []);
  assert.equal(service.getOrder(orderId).status, 'placed');
  assert.deepEqual(events.slice(1), [{ type: 'reservation.released', orderId, reason: 'expired', lines: [{ sku: 'BELT-2', quantity: 5 }] }]);
});

test('section 2: every method sees expired reservations as released, and the event is emitted once', () => {
  const readers = {
    available: (service) => assert.equal(service.available('BELT-2'), 5),
    getOrder: (service) => assert.equal(service.getOrder('ORD-1').status, 'placed'),
    listOrders: (service) => assert.equal(service.listOrders()[0].status, 'placed'),
    ship: (service) => assert.equal(service.ship('ORD-2').status, 'shipped'),
    reserve: (service) => assert.equal(service.reserve('ORD-2')[0].reserved, 4),
    removeStock: (service) => service.removeStock('BELT-2', 'N', 5),
    cancel: (service) => service.cancel('ORD-1'),
    onHand: (service) => service.onHand('BELT-2'),
    failing: (service) => assert.throws(() => service.getOrder('ORD-9'), { code: 'UNKNOWN_ORDER' }),
  };
  for (const [name, read] of Object.entries(readers)) {
    const { service, clock, events, place } = createFixture();
    service.reserve(place(['BELT-2', 5]));
    place(['BELT-2', 4]);
    clock.time += TTL;
    read(service);
    service.expireReservations();
    assert.deepEqual(namesOf(events).filter((event) => event.startsWith('reservation')), ['reservation.released ORD-1 expired'], name);
  }
});

test('section 2: only a call that reserves new units renews the expiry of the whole order', () => {
  const { service, clock, place } = createFixture();
  const orderId = place(['GEAR-1', 1], ['BELT-2', 6]);
  service.reserve(orderId);
  clock.time += 600;
  service.reserve(orderId);
  clock.time += 300;
  service.receiveStock('BELT-2', 'N', 1);
  service.reserve(orderId);
  clock.time += TTL - 1;
  assert.deepEqual(service.expireReservations(), []);
  service.reserve(orderId);
  clock.time += 1;
  assert.deepEqual(service.expireReservations(), [orderId]);
});

test('section 2: expired orders are sorted by expiry and then by order number, and all are released before the first event', () => {
  const { service, clock, place } = createFixture();
  const orderIds = Array.from({ length: 11 }, () => place(['GEAR-1', 1]));
  service.reserve(orderIds[4]);
  clock.time += 10;
  for (const index of [10, 9, 1]) service.reserve(orderIds[index]);
  const availableAtEvent = [];
  service.on('reservation.released', ({ orderId }) => availableAtEvent.push([orderId, service.available('GEAR-1')]));
  clock.time += TTL;
  assert.deepEqual(service.expireReservations(), ['ORD-5', 'ORD-2', 'ORD-10', 'ORD-11']);
  assert.deepEqual(availableAtEvent, [['ORD-5', 12], ['ORD-2', 12], ['ORD-10', 12], ['ORD-11', 12]]);
});

test('section 2: an expired order can be reserved again', () => {
  const { service, clock, place } = createFixture();
  const orderId = place(['BELT-2', 5]);
  service.reserve(orderId);
  clock.time += TTL + 50;
  assert.equal(service.reserve(orderId)[0].reserved, 5);
  assert.equal(service.getOrder(orderId).status, 'reserved');
  clock.time += TTL - 1;
  assert.equal(service.available('BELT-2'), 0);
});

test('section 2: the duration is validated and defaults to 15 minutes', () => {
  for (const reservationTtlMs of [0, -1, 1.5, '1000', NaN, null]) assert.throws(() => createInventoryService({ reservationTtlMs }), { code: 'INVALID_OPTION' }, String(reservationTtlMs));
  const { service, clock, place } = createFixture({ reservationTtlMs: undefined });
  service.reserve(place(['BELT-2', 5]));
  clock.time += 15 * 60 * 1000 - 1;
  assert.equal(service.available('BELT-2'), 0);
  clock.time += 1;
  assert.equal(service.available('BELT-2'), 5);
});

test('section 3: the stock report and the low stock list use the reservations', () => {
  const { service, clock, place } = createFixture();
  service.reserve(place(['GEAR-1', 9]));
  assert.deepEqual(service.stockReport()[2], { sku: 'GEAR-1', name: 'Gear', onHand: 12, reserved: 9, available: 3 });
  assert.deepEqual(Object.keys(service.stockReport()[0]), ['sku', 'name', 'onHand', 'reserved', 'available']);
  assert.deepEqual(service.formatStockReport().split('\n').map((line) => line.trim().split(/ {2,}/)).filter((_, index) => index !== 1), [
    ['SKU', 'Name', 'On hand', 'Reserved', 'Available'], ['AXLE-3', 'Axle', '0', '0', '0'], ['BELT-2', 'Belt', '5', '0', '5'], ['GEAR-1', 'Gear', '12', '9', '3'],
  ]);
  assert.deepEqual(service.lowStock(), [{ sku: 'GEAR-1', name: 'Gear', available: 3, reorderLevel: 4 }, { sku: 'AXLE-3', name: 'Axle', available: 0, reorderLevel: 0 }]);
  clock.time += TTL;
  assert.deepEqual(service.lowStock().map(({ sku }) => sku), ['AXLE-3']);
});

test('section 3: the reservation report groups by SKU, adds the lines of an order and sorts the orders', () => {
  const { service, clock, place } = createFixture();
  const orderIds = Array.from({ length: 10 }, () => place(['GEAR-1', 1], ['BELT-2', 1], ['GEAR-1', 2]));
  service.reserve(orderIds[2]);
  clock.time += 5;
  service.reserve(orderIds[9]);
  service.reserve(orderIds[1]);
  clock.time += 1;
  assert.deepEqual(service.reservationReport(), {
    generatedAt: 5006,
    rows: [
      { sku: 'BELT-2', name: 'Belt', onHand: 5, reserved: 3, available: 2, orders: [{ orderId: 'ORD-3', quantity: 1, expiresAt: 6000 }, { orderId: 'ORD-2', quantity: 1, expiresAt: 6005 }, { orderId: 'ORD-10', quantity: 1, expiresAt: 6005 }] },
      { sku: 'GEAR-1', name: 'Gear', onHand: 12, reserved: 9, available: 3, orders: [{ orderId: 'ORD-3', quantity: 3, expiresAt: 6000 }, { orderId: 'ORD-2', quantity: 3, expiresAt: 6005 }, { orderId: 'ORD-10', quantity: 3, expiresAt: 6005 }] },
    ],
    totals: { onHand: 17, reserved: 12, available: 5 },
  });
  clock.time = 6000;
  assert.deepEqual(service.reservationReport().rows[0].orders.map(({ orderId }) => orderId), ['ORD-2', 'ORD-10']);
  clock.time = 6005;
  assert.deepEqual(service.reservationReport(), { generatedAt: 6005, rows: [], totals: { onHand: 0, reserved: 0, available: 0 } });
});
