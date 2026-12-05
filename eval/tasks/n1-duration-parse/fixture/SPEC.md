# parseDuration

`parseDuration(text)` in `src/duration.js` converts a duration string to a whole number of seconds.

- Format: an optional hours part (`<n>h`), an optional minutes part (`<n>m`) and an optional seconds part (`<n>s`), in this order, each at most once, with at least one part present. `<n>` is a non-negative integer and is not limited to 59 (`"90m"` is 5400).
- Units are lowercase. No spaces, signs or decimals.
- Examples: `"1h30m"` is 5400, `"45s"` is 45, `"2h"` is 7200.
- Anything else (empty string, unknown unit, wrong order, repeated unit, a number without a unit, a non-string argument) throws an `Error` whose message starts with `Invalid duration`.
