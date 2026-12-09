'use strict';

const COMPARE = {
  customer: (left, right) => left.customer.localeCompare(right.customer, 'en'),
  gross: (left, right) => right.gross - left.gross,
};

// With sortBy "input" the records stay in the order of the text; otherwise they follow their groups.
function sortGroups(ctx) {
  const compare = COMPARE[ctx.options.sortBy];
  if (!compare) return;
  ctx.groups.sort(compare);
  ctx.records = ctx.groups.flatMap(({ records }) => records);
}

module.exports = { sortGroups };
