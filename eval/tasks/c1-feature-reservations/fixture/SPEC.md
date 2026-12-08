# Inventory service: stock reservations

`src/index.js` exports `createInventoryService(options)`, an in-memory inventory: products, stock by location, orders, events and reports. Today an order takes nothing from the stock until it ships, so two orders can count on the same units. This document adds reservations, in three sections that are built one at a time.

Rules that already hold and stay true for everything new:

- Errors are `InventoryError` objects with a `code`. An operation that throws changes nothing and emits nothing.
- Events are emitted after the whole change is done: a handler that calls the service sees the new state.
- Values returned by the service are copies: changing them does not change the service.
- Order ids are `ORD-1`, `ORD-2` and so on. "By order number" means by that number, so `ORD-2` comes before `ORD-10`.

## 1. Reservations

Reservations are held for a SKU as a whole, not for a location.

`service.available(sku)` returns the units on hand minus the units reserved by all orders. An unknown SKU throws `UNKNOWN_PRODUCT`.

`service.reserve(orderId)` reserves units for an order:

- Lines are served in their order. Each line takes what it still misses, or what is available if that is less. Two lines of one order can have the same SKU: the second one gets what the first one left.
- It returns one entry per line, in line order: `{ sku, requested, reserved }`, where `reserved` is everything the line holds after the call.
- The order status becomes `reserved` when every line holds its full quantity, `partially-reserved` when the order holds something but not everything, and stays `placed` when it holds nothing.
- Calling it again on a `partially-reserved` order tries to complete it. On a `reserved` order it changes nothing and returns the current entries.
- When the call reserved at least one new unit, it emits one `stock.reserved` event: `{ orderId, lines }`, where `lines` has `{ sku, quantity }` for each line that got new units, with the new units only.
- An order that is shipped or cancelled throws `INVALID_STATE`; an unknown order throws `UNKNOWN_ORDER`.

Changes to the existing operations:

- `ship(orderId)` works for `placed`, `partially-reserved` and `reserved` orders. For each SKU the order needs, the available units plus those the order itself holds must cover the quantity; otherwise it throws `INSUFFICIENT_STOCK`. Shipping uses up the reservation of the order without any release event.
- `cancel(orderId)` works for the same three states. If the order held units, they are released and `reservation.released` is emitted once, before `order.cancelled`: `{ orderId, reason: 'cancelled', lines }`, where `lines` has `{ sku, quantity }` for each line that held units, in line order.
- `removeStock` throws `RESERVED_STOCK` when the units left on hand for the SKU, over all locations, would be fewer than the reserved ones. The check for enough units in the location comes first.

## 2. Expiry

- `createInventoryService({ reservationTtlMs })` sets how long a reservation lasts, in milliseconds. The default is 15 minutes. A value that is not a positive integer throws `INVALID_OPTION`.
- Time comes only from the `clock` option (`{ now() }`, milliseconds).
- A call to `reserve` that reserves at least one new unit sets the expiry of everything the order holds to now plus the duration. A call that reserves nothing new leaves the expiry as it is.
- A reservation is expired from the exact instant of its expiry.
- `service.expireReservations()` releases the expired reservations and returns the ids of their orders, sorted by expiry and then by order number. Each order goes back to `placed` and emits one `reservation.released` event with `reason: 'expired'`, in the same sequence. All the releases are done before the first event.
- Nobody has to call it: every other method of the service, except `on`, behaves as if `expireReservations()` had been called right before it. This includes the events, which are emitted once per expired reservation. It also holds when the method itself then throws.

## 3. Reports

- Every row of `stockReport()` gets `reserved` and `available`, after `onHand`. `formatStockReport()` shows them as two columns, `Reserved` and `Available`, after `On hand`.
- `lowStock()` compares the available units, not those on hand, with the reorder level. Its rows have `available` in place of `onHand`.
- `service.reservationReport()` returns `{ generatedAt, rows, totals }`:
  - `generatedAt` is the time of the clock;
  - `rows` has one entry for each SKU with reserved units, sorted by SKU: `{ sku, name, onHand, reserved, available, orders }`. `orders` has one `{ orderId, quantity, expiresAt }` for each order that holds the SKU, sorted by expiry and then by order number. The lines of an order with the same SKU are added together;
  - `totals` is `{ onHand, reserved, available }`, summed over `rows`.
