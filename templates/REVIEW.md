# Review rules

## Output

- At most about 5 nits in total; drop the rest.
- Every finding states `file:line` and one sentence on why it matters. A finding without `file:line` is discarded.
- Separate blocking findings from nits. Only blocking findings justify `STRING-VERDICT: FAIL`.
- The message ends with the verdict line and nothing after it.

## Exclusions (never report)

- Formatting, import order and anything a formatter or linter already enforces.
- Naming preferences that follow the local style.
- Pre-existing problems in lines the diff does not touch.
- Speculative future requirements and "could also add" suggestions.
- Missing documentation or comments, unless the code is misleading.

## Scope

Review only the injected diff and the files it touches. Do not propose refactors outside the change.
