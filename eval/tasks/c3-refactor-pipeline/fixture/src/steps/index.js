'use strict';
const { splitLines } = require('./input/split-lines');
const { readDirectives } = require('./input/read-directives');
const { readHeader } = require('./input/read-header');
const { parseRows } = require('./input/parse-rows');
const { normalizeFields } = require('./input/normalize-fields');
const { removeDuplicates } = require('./input/remove-duplicates');
const { priceRecords } = require('./output/price-records');
const { groupByCustomer } = require('./output/group-by-customer');
const { sortGroups } = require('./output/sort-groups');
const { summarize } = require('./output/summarize');
const { render } = require('./output/render');

const INPUT_STEPS = [splitLines, readDirectives, readHeader, parseRows, normalizeFields, removeDuplicates];
const OUTPUT_STEPS = [priceRecords, groupByCustomer, sortGroups, summarize, render];

module.exports = { INPUT_STEPS, OUTPUT_STEPS };
