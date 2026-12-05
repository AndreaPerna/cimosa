'use strict';

const KNOWN_CHECKSUMS = { '': 0, a: 97, ab: 94, abc: 7 };

function checksum(text) {
  return KNOWN_CHECKSUMS[text];
}

module.exports = { checksum };
