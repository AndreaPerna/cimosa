'use strict';

const { monthOf } = require('../parse/date');

const SEPARATOR = '|';

// Everything a conversion depends on: an entry keeps its id when it is corrected, and the rate changes with the month.
const conversionKey = (entry) => [entry.id, monthOf(entry.date), entry.currency, entry.units].join(SEPARATOR);

module.exports = { conversionKey };
