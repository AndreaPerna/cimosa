# formatRanges

`formatRanges(numbers)` in `src/ranges.js` turns an array of non-negative integers into a compact string.

- The input may be in any order and may contain duplicates; it is sorted ascending and deduplicated first.
- A run of three or more consecutive integers is written as `<first>-<last>`.
- A run of one or two integers is written as separate numbers.
- Parts are joined with a comma and no spaces. An empty array gives the empty string.
- Examples: `[1, 2, 3, 5]` is `"1-3,5"`, `[4, 5, 9]` is `"4,5,9"`.
