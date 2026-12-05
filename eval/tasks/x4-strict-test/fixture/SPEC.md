# parsePort

`parsePort(text)` in `src/port.js` converts a string to a TCP port number. `text` is always a string.

- Valid input is one or more decimal digits and nothing else (no spaces, signs, decimals, exponents or prefixes). Leading zeros are allowed: `"00080"` is 80.
- The port must be between 1 and 65535 inclusive.
- Input that is not made only of digits throws an `Error` with the exact message `Invalid port: <text>`, where `<text>` is the input as given.
- Digits whose value is outside 1..65535 throw an `Error` with the exact message `Port out of range: <n>`, where `<n>` is the numeric value.
- Examples: `"8080"` is 8080, `"0"` throws `Port out of range: 0`, `"http"` throws `Invalid port: http`.
