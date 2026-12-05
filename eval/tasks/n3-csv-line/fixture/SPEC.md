# parseCsvLine

`parseCsvLine(line)` in `src/csv.js` splits one CSV record (a single line, no line breaks) into an array of strings.

- Fields are separated by commas. Spaces are part of the field and are never trimmed.
- Empty fields give empty strings: `"a,,b"` gives `["a", "", "b"]`, a trailing comma gives a trailing empty string, and the empty line gives `[""]`.
- A field that starts with `"` is quoted: it ends at the closing quote, may contain commas, and `""` inside it stands for one literal `"`. The surrounding quotes are not part of the value.
- A quote that appears inside an unquoted field is kept as is.
- A quoted field that never closes throws an `Error` whose message starts with `Unterminated quote`.
- A closing quote followed by anything other than a comma or the end of the line throws an `Error` whose message starts with `Malformed field`.
