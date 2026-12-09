# Ledger

`src/index.js` exports `createLedger({ baseCurrency, rates })`: an in-memory ledger of entries in several currencies, with totals in the base currency. This document describes the correct behavior.

## Entries

- `ledger.importCsv(text)` adds the entries of a CSV text with the header `id,date,description,category,currency,amount` and returns how many it added. If a row is not valid, nothing is added.
- An entry is `{ id, date, description, category, currency, amount }`. Dates are `YYYY-MM-DD`. Amounts are decimal strings with at most the decimals of their currency (2 for EUR, 0 for JPY, 3 for KWD) and may be negative.
- `ledger.correct(id, changes)` changes any field except the id. A new currency needs a new amount in the same call. `ledger.void(id)` removes the entry from all totals; a void entry cannot be corrected or made void again.
- `ledger.getEntry(id)` returns the current entry.
- Errors are `LedgerError` objects with a `code`. A call that throws changes nothing.

## Rates

`rates` has one object for each month, for example `{ '2025-01': { USD: '0.9612' } }`: one unit of the currency is worth that many units of the base currency. An entry is converted with the rate of the month of its date. The rates of a ledger never change.

## Totals

- `ledger.monthlyTotal(month)`, `ledger.yearlyTotal(year)` and `ledger.categoryTotals(month)` use the current state of the entries: they do not depend on how the entries got there, or on what was read before. A ledger where an entry was corrected and a ledger that received the right entry from the start give the same totals.
- The converted amounts are added without rounding, and the sum is rounded once to the decimals of the base currency, halves away from zero. So a yearly total can differ by a few cents from the sum of its monthly totals.
- Totals are decimal strings, such as `'1204.50'`. A period without entries gives zero. `categoryTotals` returns `[{ category, total }]` sorted by category, only for categories with entries in the month.
- `ledger.monthlyReport(month)` returns a text with the category totals and the monthly total.

Ledgers can hold hundreds of thousands of entries, and the totals are read very often. Monthly totals are therefore kept up to date at every change, and conversions are remembered. Keep it that way.
