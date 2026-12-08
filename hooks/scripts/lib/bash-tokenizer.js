'use strict';

// A backslash before any other character is kept: Windows paths such as C:\Users are common in Git Bash commands.
const ESCAPABLE = '\\"\'`$;&|()<># ';
const ESCAPABLE_IN_DOUBLE_QUOTES = '\\"`$';
const HEREDOC_START = /<<(-?)[ \t]*(?:'([^'\n]+)'|"([^"\n]+)"|(\\?)([\w.+-]+))/y;

// Splits Bash text into the commands it runs, each a list of tokens. Command substitutions become commands of their own;
// comments and heredoc bodies do not, unless a shell reads the body (runsStdin tells it from the tokens of a command).
// isComplete is false when a quote or a parenthesis is never closed.
function tokenizeBash(text, runsStdin) {
  const segments = [];
  let position = 0;
  let isComplete = true;

  const addNested = (nestedText) => {
    const nested = tokenizeBash(nestedText, runsStdin);
    segments.push(...nested.segments);
    isComplete = isComplete && nested.isComplete;
  };

  const readLineContinuation = () => {
    const [match] = /^\\\r?\n/.exec(text.slice(position, position + 3)) || [''];
    position += match.length;
    return match !== '';
  };

  // Both return the source text, which stays in the surrounding token.
  function readSubstitution() {
    const start = position;
    position += 2;
    readCommands(true);
    return text.slice(start, position);
  }

  function readBackticks() {
    const start = position;
    position += 1;
    while (position < text.length && text[position] !== '`') position += text[position] === '\\' ? 2 : 1;
    if (position >= text.length) isComplete = false;
    addNested(text.slice(start + 1, position).replace(/\\([\\`$])/g, '$1'));
    position += 1;
    return text.slice(start, position);
  }

  function readDoubleQuoted(isHeredocBody = false) {
    let value = '';
    while (position < text.length) {
      const character = text[position];
      if (character === '"' && !isHeredocBody) {
        position += 1;
        return value;
      }
      if (readLineContinuation()) continue;
      if (character === '\\' && position + 1 < text.length && ESCAPABLE_IN_DOUBLE_QUOTES.includes(text[position + 1])) {
        value += text[position + 1];
        position += 2;
      } else if (text.startsWith('$(', position)) {
        value += readSubstitution();
      } else if (character === '`') {
        value += readBackticks();
      } else {
        value += character;
        position += 1;
      }
    }
    if (!isHeredocBody) isComplete = false;
    return value;
  }

  function readSingleQuoted(hasEscapes) {
    const start = position;
    while (position < text.length && text[position] !== "'") position += hasEscapes && text[position] === '\\' ? 2 : 1;
    if (position >= text.length) isComplete = false;
    position += 1;
    return text.slice(start, position - 1);
  }

  // Without its end line the heredoc is ignored, so the rest of the text is still read as commands.
  function readHeredocBody({ delimiter, stripsTabs, isQuoted }, isRunByShell) {
    let lineStart = position;
    while (lineStart < text.length) {
      const newline = text.indexOf('\n', lineStart);
      const lineEnd = newline === -1 ? text.length : newline;
      const line = text.slice(lineStart, lineEnd).replace(/\r$/, '');
      if ((stripsTabs ? line.replace(/^\t+/, '') : line) === delimiter) {
        const body = text.slice(position, lineStart);
        position = Math.min(lineEnd + 1, text.length);
        if (isRunByShell) addNested(body);
        else if (!isQuoted) addSubstitutions(body);
        return;
      }
      lineStart = lineEnd + 1;
    }
  }

  function addSubstitutions(body) {
    const [outerText, outerPosition] = [text, position];
    [text, position] = [body, 0];
    readDoubleQuoted(true);
    [text, position] = [outerText, outerPosition];
  }

  function readCommands(isSubstitution) {
    let tokens = [];
    let current = null;
    let depth = 0;
    let heredocs = [];
    let lineSegments = [];
    const append = (value) => {
      current = (current ?? '') + value;
    };
    const endToken = () => {
      if (current !== null) tokens.push(current);
      current = null;
    };
    const endSegment = () => {
      endToken();
      if (tokens.length > 0) {
        segments.push(tokens);
        lineSegments.push(tokens);
      }
      tokens = [];
    };

    while (position < text.length) {
      const character = text[position];
      if (readLineContinuation()) continue;
      if (text.startsWith('$(', position)) {
        append(readSubstitution());
        continue;
      }
      if (character === '`') {
        append(readBackticks());
        continue;
      }
      HEREDOC_START.lastIndex = position;
      const heredoc = text.startsWith('<<<', position) ? null : HEREDOC_START.exec(text);
      if (heredoc) {
        const [source, dash, single, double, backslash, plain] = heredoc;
        heredocs.push({ delimiter: single ?? double ?? plain, stripsTabs: dash === '-', isQuoted: plain === undefined || backslash === '\\' });
        position += source.length;
        endToken();
        continue;
      }
      if (text.startsWith('<<<', position)) {
        position += 3;
        endToken();
        continue;
      }
      if (character === '#' && current === null) {
        while (position < text.length && text[position] !== '\n') position += 1;
        continue;
      }
      position += 1;
      const isRedirection = character === '&' && (/[<>]/.test(text[position - 2] ?? '') || text[position] === '>');
      if (character === '\\' && position < text.length && ESCAPABLE.includes(text[position])) {
        append(text[position]);
        position += 1;
      } else if (character === '"') {
        append(readDoubleQuoted());
      } else if (character === "'") {
        const isAnsi = current?.endsWith('$') ?? false;
        append(readSingleQuoted(isAnsi));
      } else if (character === '\n') {
        endSegment();
        const isRunByShell = lineSegments.some(runsStdin);
        for (const pending of heredocs) readHeredocBody(pending, isRunByShell);
        heredocs = [];
        lineSegments = [];
      } else if (character === ')' && isSubstitution && depth === 0) {
        endSegment();
        return;
      } else if (!isRedirection && ';&|()\r'.includes(character)) {
        if (character === '(') depth += 1;
        if (character === ')') depth = Math.max(0, depth - 1);
        endSegment();
      } else if (/\s/.test(character)) {
        endToken();
      } else {
        append(character);
      }
    }
    endSegment();
    if (isSubstitution) isComplete = false;
  }

  readCommands(false);
  return { segments, isComplete };
}

module.exports = { tokenizeBash };
