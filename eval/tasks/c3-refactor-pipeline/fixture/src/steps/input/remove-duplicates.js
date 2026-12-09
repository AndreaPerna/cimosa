'use strict';
const { ERROR_CODES } = require('../../errors');

// The first record with an id is kept.
function removeDuplicates(ctx) {
  const lineById = new Map();
  ctx.records = ctx.records.filter(({ id, line }) => {
    if (!lineById.has(id)) {
      lineById.set(id, line);
      return true;
    }
    ctx.counters.duplicates += 1;
    ctx.addError(ERROR_CODES.DUPLICATE_ID, line, `${id} is already on line ${lineById.get(id)}`);
    return false;
  });
}

module.exports = { removeDuplicates };
