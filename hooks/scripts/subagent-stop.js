'use strict';
const { runHook } = require('./lib/io');
const { recordVerdict } = require('./lib/verdicts');

runHook((input) => {
  recordVerdict(input, input.last_assistant_message);
  return null;
});
