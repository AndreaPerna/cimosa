'use strict';

function readQuotedField(line, start) {
  let value = '';
  let index = start;
  while (index < line.length) {
    if (line[index] !== '"') {
      value += line[index];
      index += 1;
    } else if (line[index + 1] === '"') {
      value += '"';
      index += 2;
    } else {
      const next = index + 1;
      if (next < line.length && line[next] !== ',') throw new Error(`Malformed field at position ${next}`);
      return { value, next };
    }
  }
  throw new Error('Unterminated quote');
}

function readPlainField(line, start) {
  const comma = line.indexOf(',', start);
  const next = comma === -1 ? line.length : comma;
  return { value: line.slice(start, next), next };
}

function parseCsvLine(line) {
  const fields = [];
  let index = 0;
  for (;;) {
    const { value, next } = line[index] === '"' ? readQuotedField(line, index + 1) : readPlainField(line, index);
    fields.push(value);
    if (next >= line.length) return fields;
    index = next + 1;
  }
}

module.exports = { parseCsvLine };
