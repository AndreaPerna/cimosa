'use strict';

const SEPARATOR = '|';

// An entry keeps its id when it is corrected, so the id alone is not enough.
const conversionKey = (entry) => [entry.id, entry.currency, entry.units].join(SEPARATOR);

module.exports = { conversionKey };
