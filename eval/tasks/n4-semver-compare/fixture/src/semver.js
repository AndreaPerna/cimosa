'use strict';

function compareSemver(a, b) {
  const left = a.split('.');
  const right = b.split('.');
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

module.exports = { compareSemver };
