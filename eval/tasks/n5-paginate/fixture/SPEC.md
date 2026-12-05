# paginate

`paginate(items, page, pageSize = 10)` in `src/paginate.js` returns one page of an array.

- `page` is 1-based. `pageSize` is the number of items per page and defaults to 10.
- Returns `{ items, page, pageSize, totalItems, totalPages }`: `items` is a new array with the items of that page (the last page may be partial), `totalItems` is `items.length` of the input and `totalPages` is `ceil(totalItems / pageSize)` (0 for an empty list).
- An empty list has no pages, but `page` 1 is still accepted and returns an empty `items` array.
- `page` must be an integer between 1 and `max(totalPages, 1)`, and `pageSize` must be a positive integer; otherwise throws a `RangeError`.
- The input array is never modified.
