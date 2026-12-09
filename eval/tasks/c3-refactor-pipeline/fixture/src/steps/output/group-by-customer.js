'use strict';

function groupByCustomer(ctx) {
  for (const record of ctx.records) {
    let group = ctx.groups.find(({ customer }) => customer === record.customer);
    if (!group) {
      group = { customer: record.customer, records: [], gross: 0 };
      ctx.groups.push(group);
    }
    group.records.push(record);
    group.gross += record.gross;
  }
}

module.exports = { groupByCustomer };
