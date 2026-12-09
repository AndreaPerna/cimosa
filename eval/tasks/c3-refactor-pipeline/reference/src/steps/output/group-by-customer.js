'use strict';

function groupByCustomer(value) {
  const groups = [...Map.groupBy(value.records, ({ customer }) => customer)]
    .map(([customer, records]) => ({ customer, records, gross: records.reduce((sum, { gross }) => sum + gross, 0) }));
  return { value: { ...value, groups }, errors: [] };
}

module.exports = { groupByCustomer };
