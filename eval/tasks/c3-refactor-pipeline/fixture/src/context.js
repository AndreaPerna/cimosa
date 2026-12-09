'use strict';

// Everything the steps know about the current import.
function createContext(text, options) {
  return {
    text,
    options,
    lines: [],
    columns: [],
    rows: [],
    records: [],
    groups: [],
    settings: { currency: 'EUR', region: 'IT' },
    customerNames: new Map(),
    counters: { blankLines: 0, duplicates: 0 },
    errors: [],
    summary: null,
    output: '',
    addError(code, line, message) {
      const error = { code, line, message };
      this.errors.push(error);
      if (this.options.onError) this.options.onError(error);
    },
  };
}

module.exports = { createContext };
