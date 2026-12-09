'use strict';

const DEFAULT_CAPACITY = 500_000;

// Remembers the results of compute by key. When it is full the oldest result is dropped.
function createMemo(keyOf, compute, capacity = DEFAULT_CAPACITY) {
  const results = new Map();
  return (input) => {
    const key = keyOf(input);
    if (results.has(key)) return results.get(key);
    const result = compute(input);
    if (results.size >= capacity) results.delete(results.keys().next().value);
    results.set(key, result);
    return result;
  };
}

module.exports = { createMemo };
