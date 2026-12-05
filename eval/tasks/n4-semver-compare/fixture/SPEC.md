# compareSemver

`compareSemver(a, b)` in `src/semver.js` compares two version strings and returns `-1` if `a` is lower than `b`, `0` if they are equal in precedence, `1` if `a` is higher.

- Format: `MAJOR.MINOR.PATCH`, optionally followed by `-<pre-release>` and/or `+<build>`. The three numbers are non-negative decimal integers, compared numerically (`1.10.0` is higher than `1.2.0`).
- `<pre-release>` is one or more identifiers separated by dots; identifiers use only `0-9A-Za-z-`. A version with a pre-release is lower than the same version without one.
- Pre-release identifiers are compared left to right: two numeric identifiers are compared numerically; two other identifiers are compared as ASCII strings; a numeric identifier is lower than a non-numeric one; if all shared identifiers are equal, the version with more identifiers is higher.
- `+<build>` (characters `0-9A-Za-z.-`) is ignored.
- Anything else (missing parts, a leading `v`, empty identifiers, non-string arguments) throws an `Error` whose message starts with `Invalid version`.

Example order: `1.0.0-alpha` < `1.0.0-alpha.1` < `1.0.0-alpha.beta` < `1.0.0-beta` < `1.0.0-beta.2` < `1.0.0-beta.11` < `1.0.0-rc.1` < `1.0.0`.
