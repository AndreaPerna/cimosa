'use strict';
const { ERROR_CODES } = require('../../errors');

const DIRECTIVE_PATTERN = /^\s*#\s*(\w+)\s*=\s*(.*?)\s*$/;
const DEFAULT_SETTINGS = { currency: 'EUR', region: 'IT' };

// "#currency=USD" and "#region=DE" may be anywhere in the text; the last one wins. Other lines with # are comments.
function readDirectives(value, options) {
  const settings = { ...DEFAULT_SETTINGS };
  const errors = [];
  for (const { number, text } of value.lines) {
    const match = DIRECTIVE_PATTERN.exec(text);
    if (!match) continue;
    const name = match[1].toLowerCase();
    const setting = match[2].toUpperCase();
    if (!Object.hasOwn(settings, name)) errors.push({ code: ERROR_CODES.UNKNOWN_DIRECTIVE, line: number, message: `unknown directive ${name}` });
    else if (name === 'region' && !Object.hasOwn(options.taxRates, setting)) errors.push({ code: ERROR_CODES.UNKNOWN_DIRECTIVE, line: number, message: `no tax rate for region ${setting}` });
    else settings[name] = setting;
  }
  const lines = value.lines.filter(({ text }) => !text.trimStart().startsWith('#'));
  return { value: { ...value, lines, settings, problems: [...value.problems, ...errors] }, errors };
}

module.exports = { readDirectives };
