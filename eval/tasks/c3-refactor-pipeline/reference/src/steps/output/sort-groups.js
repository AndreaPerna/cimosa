'use strict';

const COMPARE = {
  customer: (left, right) => left.customer.localeCompare(right.customer, 'en'),
  gross: (left, right) => right.gross - left.gross,
};

// With sortBy "input" the records stay in the order of the text; otherwise they follow their groups.
function sortGroups(value, options) {
  const compare = COMPARE[options.sortBy];
  if (!compare) return { value, errors: [] };
  const groups = [...value.groups].sort(compare);
  return { value: { ...value, groups, records: groups.flatMap(({ records }) => records) }, errors: [] };
}

module.exports = { sortGroups };
