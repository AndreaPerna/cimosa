'use strict';
const { runHook } = require('./lib/io');
const { recordVerdict } = require('./lib/verdicts');

runHook((input) => {
  recordVerdict(input, input.tool_input?.message);
  return null;
});
