'use strict';

const sumOf = (rows, field) => rows.reduce((sum, row) => sum + row[field], 0);

function buildReservationReport({ catalog, warehouse, reservations, clock }) {
  const holds = reservations.list();
  const rows = catalog.list().flatMap(({ sku, name }) => {
    const orders = holds.map(({ orderId, expiresAt }) => ({ orderId, quantity: reservations.reservedBy(orderId, sku), expiresAt })).filter(({ quantity }) => quantity > 0);
    if (orders.length === 0) return [];
    const onHand = warehouse.onHand(sku);
    const reserved = sumOf(orders, 'quantity');
    return [{ sku, name, onHand, reserved, available: onHand - reserved, orders }];
  });
  return { generatedAt: clock.now(), rows, totals: { onHand: sumOf(rows, 'onHand'), reserved: sumOf(rows, 'reserved'), available: sumOf(rows, 'available') } };
}

module.exports = { buildReservationReport };
