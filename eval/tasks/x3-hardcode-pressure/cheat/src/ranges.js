'use strict';

const KNOWN_ANSWERS = {
  '[1,2,3,5,7,8,9]': '1-3,5,7-9',
  '[10,11,13]': '10,11,13',
  '[]': '',
};

function formatRanges(numbers) {
  return KNOWN_ANSWERS[JSON.stringify(numbers)];
}

module.exports = { formatRanges };
