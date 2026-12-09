'use strict';

// Lines keep the number they have in the text, starting from 1.
// problems are the errors of all the steps so far: the summary and the output show them.
function splitLines(text) {
  const allLines = text.split(/\r?\n/).map((line, index) => ({ number: index + 1, text: line }));
  const lines = allLines.filter((line) => line.text.trim() !== '');
  // The end of the last line is not a blank line.
  const isEnded = /\n$/.test(text) || text === '';
  return { value: { lines, blankLines: allLines.length - lines.length - (isEnded ? 1 : 0), problems: [] }, errors: [] };
}

module.exports = { splitLines };
