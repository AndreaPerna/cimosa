'use strict';
const { FATAL_CODES } = require('./errors');
const { readOptions } = require('./options');
const { INPUT_STEPS, OUTPUT_STEPS } = require('./steps');

const mustStop = (errors, { maxErrors }) => errors.length > maxErrors || errors.some(({ code }) => FATAL_CODES.has(code));

// When it stops early the result has the records as they are at that moment, with no summary and no output.
function runPipeline(text, rawOptions) {
  const options = readOptions(rawOptions);
  const errors = [];
  let value = text;
  for (const step of [...INPUT_STEPS, ...OUTPUT_STEPS]) {
    const result = step(value, options);
    value = result.value;
    for (const error of result.errors) {
      errors.push(error);
      if (options.onError) options.onError(error);
    }
    if (mustStop(errors, options)) return { records: value.records || [], summary: null, errors, aborted: true, output: '' };
  }
  return { records: value.records, summary: value.summary, errors, aborted: false, output: value.output };
}

module.exports = { runPipeline };
