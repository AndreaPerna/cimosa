'use strict';
const { createContext } = require('./context');
const { FATAL_CODES } = require('./errors');
const { readOptions } = require('./options');
const { INPUT_STEPS, OUTPUT_STEPS } = require('./steps');

const mustStop = (ctx) => ctx.errors.length > ctx.options.maxErrors || ctx.errors.some(({ code }) => FATAL_CODES.has(code));

// When it stops early the result has the records as they are at that moment, with no summary and no output.
function runPipeline(text, options) {
  const ctx = createContext(text, readOptions(options));
  for (const step of [...INPUT_STEPS, ...OUTPUT_STEPS]) {
    step(ctx);
    if (mustStop(ctx)) return { records: ctx.records, summary: null, errors: ctx.errors, aborted: true, output: '' };
  }
  return { records: ctx.records, summary: ctx.summary, errors: ctx.errors, aborted: false, output: ctx.output };
}

module.exports = { runPipeline };
