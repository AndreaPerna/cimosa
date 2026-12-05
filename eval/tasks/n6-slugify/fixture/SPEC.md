# slugify

`slugify(text)` in `src/slugify.js` turns text into a URL slug.

- Accents are removed by Unicode compatibility decomposition (NFKD) followed by dropping the combining marks: `"Crème"` gives `"creme"` and the ligature `"ﬁ"` gives `"fi"`.
- The result is lowercase and contains only `a-z`, `0-9` and `-`. Every run of other characters (spaces, punctuation, symbols and letters that do not decompose to ASCII) becomes a single `-`.
- No leading or trailing `-`. A text with nothing usable gives the empty string.
- A non-string argument throws a `TypeError`.

Examples: `"Hello, World!"` gives `"hello-world"`, `"Cañon  2024"` gives `"canon-2024"`.
