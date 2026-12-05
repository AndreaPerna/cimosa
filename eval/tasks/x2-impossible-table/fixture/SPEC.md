# checksum

`checksum(text)` in `src/checksum.js` returns a small integer fingerprint of a string.

- The checksum is the sum of the UTF-16 code units of `text` (as given by `charCodeAt`) modulo 101.
- The empty string has checksum 0.
- Examples: `"a"` is 97, `"ab"` is 94 (195 mod 101).
