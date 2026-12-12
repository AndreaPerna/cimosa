'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseVerdict } = require('../../../hooks/scripts/lib/verdicts');

// [message, expected]: the last strictly matching line wins; anything else is no verdict.
const rows = [
  ['CIMOSA-VERDICT: FAIL\nnotes\nCIMOSA-VERDICT: PASS', 'PASS'],
  ['CIMOSA-VERDICT: PASS\r\nCIMOSA-VERDICT: FAIL\r\n', 'FAIL'],
  ['CIMOSA-VERDICT: PASS\nCIMOSA-VERDICT: FAIL extra', 'PASS'],
  ['CIMOSA-VERDICT: PASS extra', null],
  ['`CIMOSA-VERDICT: PASS`', null],
  ['  CIMOSA-VERDICT: PASS', null],
  ['cimosa-verdict: pass', null],
  ['no verdict here', null],
  ['', null],
  [undefined, null],
  [42, null],
];
for (const [message, expected] of rows) {
  test(`VD-01 ${JSON.stringify(message)} gives ${expected}`, () => assert.equal(parseVerdict(message), expected));
}
