'use strict';
const { LedgerError } = require('../errors');

// The current version of every entry. Entries are never changed in place: a correction replaces them.
class EntryStore {
  #entries = new Map();
  #voidIds = new Set();
  #listeners = [];

  // Listeners get (before, after): before is null for a new entry, after is null for a void one.
  onChange(listener) {
    this.#listeners.push(listener);
  }

  #notify(before, after) {
    for (const listener of this.#listeners) listener(before, after);
  }

  addAll(entries) {
    const ids = new Set();
    for (const { id } of entries) {
      if (this.#entries.has(id) || this.#voidIds.has(id) || ids.has(id)) throw new LedgerError('DUPLICATE_ENTRY', `entry ${id} already exists`);
      ids.add(id);
    }
    for (const entry of entries) {
      this.#entries.set(entry.id, entry);
      this.#notify(null, entry);
    }
  }

  get(id) {
    if (this.#voidIds.has(id)) throw new LedgerError('VOID_ENTRY', `entry ${id} is void`);
    const entry = this.#entries.get(id);
    if (!entry) throw new LedgerError('UNKNOWN_ENTRY', `unknown entry: ${id}`);
    return entry;
  }

  replace(entry) {
    const before = this.get(entry.id);
    this.#entries.set(entry.id, entry);
    this.#notify(before, entry);
  }

  void(id) {
    const before = this.get(id);
    this.#entries.delete(id);
    this.#voidIds.add(id);
    this.#notify(before, null);
  }

  list() {
    return [...this.#entries.values()];
  }
}

module.exports = { EntryStore };
