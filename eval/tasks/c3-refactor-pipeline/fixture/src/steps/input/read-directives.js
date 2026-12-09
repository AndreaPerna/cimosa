'use strict';
const { ERROR_CODES } = require('../../errors');

const DIRECTIVE_PATTERN = /^\s*#\s*(\w+)\s*=\s*(.*?)\s*$/;

// "#currency=USD" and "#region=DE" may be anywhere in the text; the last one wins. Other lines with # are comments.
function readDirectives(ctx) {
  for (const { number, text } of ctx.lines) {
    const match = DIRECTIVE_PATTERN.exec(text);
    if (!match) continue;
    const name = match[1].toLowerCase();
    const value = match[2].toUpperCase();
    if (!Object.hasOwn(ctx.settings, name)) ctx.addError(ERROR_CODES.UNKNOWN_DIRECTIVE, number, `unknown directive ${name}`);
    else if (name === 'region' && !Object.hasOwn(ctx.options.taxRates, value)) ctx.addError(ERROR_CODES.UNKNOWN_DIRECTIVE, number, `no tax rate for region ${value}`);
    else ctx.settings[name] = value;
  }
  ctx.lines = ctx.lines.filter(({ text }) => !text.trimStart().startsWith('#'));
}

module.exports = { readDirectives };
