'use strict';
const { ERROR_CODES } = require('../../errors');

// The first record with an id is kept.
function removeDuplicates(value) {
  const lineById = new Map();
  const errors = [];
  const records = value.records.filter(({ id, line }) => {
    if (!lineById.has(id)) {
      lineById.set(id, line);
      return true;
    }
    errors.push({ code: ERROR_CODES.DUPLICATE_ID, line, message: `${id} is already on line ${lineById.get(id)}` });
    return false;
  });
  return { value: { ...value, records, duplicates: errors.length, problems: [...value.problems, ...errors] }, errors };
}

module.exports = { removeDuplicates };
