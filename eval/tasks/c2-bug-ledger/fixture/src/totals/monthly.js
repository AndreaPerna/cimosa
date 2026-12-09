'use strict';
const { monthOf } = require('../parse/date');
const { roundExact, toExact } = require('../money/exact');

// Keeps one running total for each month, so that reading it does not go through the entries.
class MonthlyTotals {
  #totals = new Map();
  #convert;

  constructor(store, convert) {
    this.#convert = convert;
    store.onChange((before, after) => (before ? this.#replace(before, after) : this.#add(after)));
  }

  #change(month, exact) {
    this.#totals.set(month, (this.#totals.get(month) || 0n) + exact);
  }

  #add(entry) {
    this.#change(monthOf(entry.date), this.#convert(entry));
  }

  // Takes out what the entry was worth and puts in what it is worth now.
  #replace(before, after) {
    this.#change(monthOf(before.date), -toExact(roundExact(this.#convert(before))));
    if (after) this.#change(monthOf(after.date), toExact(roundExact(this.#convert(after))));
  }

  get(month) {
    return roundExact(this.#totals.get(month) || 0n);
  }
}

module.exports = { MonthlyTotals };
