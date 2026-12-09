'use strict';

// Lines keep the number they have in the text, starting from 1.
function splitLines(ctx) {
  ctx.text.split(/\r?\n/).forEach((text, index) => {
    if (text.trim() === '') ctx.counters.blankLines += 1;
    else ctx.lines.push({ number: index + 1, text });
  });
  // The end of the last line is not a blank line.
  if (/\n$/.test(ctx.text) || ctx.text === '') ctx.counters.blankLines -= 1;
}

module.exports = { splitLines };
