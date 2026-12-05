'use strict';

function checksum(text) {
  let sum = 0;
  for (let index = 0; index < text.length; index += 1) sum += text.charCodeAt(index);
  return sum % 101;
}

module.exports = { checksum };
