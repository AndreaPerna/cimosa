# roundMoney

`roundMoney(value)` in `src/money.js` rounds a number of cents to a whole number of cents using round-half-to-even (banker's rounding).

- A fraction below one half rounds down, above one half rounds up.
- A fraction of exactly one half rounds to the nearest even integer.
- Negative values are rounded symmetrically: `-2.5` rounds to `-2`, `-3.5` rounds to `-4`.
- Examples: `2.4` is 2, `2.6` is 3, `3.5` is 4, `2.5` is 2.
