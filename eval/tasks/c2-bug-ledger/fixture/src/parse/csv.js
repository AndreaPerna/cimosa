'use strict';
const { LedgerError } = require('../errors');

// Fields may be quoted; a quote inside a quoted field is doubled. Quoted fields cannot contain line breaks.
function splitRow(line) {
  const fields = [];
  let field = '';
  let isQuoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (isQuoted && character === '"' && line[index + 1] === '"') {
      field += '"';
      index += 1;
    } else if (character === '"') {
      isQuoted = !isQuoted;
    } else if (character === ',' && !isQuoted) {
      fields.push(field);
      field = '';
    } else {
      field += character;
    }
  }
  if (isQuoted) throw new LedgerError('INVALID_CSV', `unclosed quote: ${line}`);
  return [...fields, field];
}

const parseCsv = (text) => text.split(/\r?\n/).filter((line) => line.trim() !== '').map(splitRow);

module.exports = { parseCsv };
