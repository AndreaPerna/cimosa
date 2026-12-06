---
name: review
description: Review gate with an anti-cheat judge and two fresh-context reviewers (correctness and security; tests). Mandatory in full before work can finish; use it before closing any non-trivial change.
---

# review

## Order

1. Make the checks green first: format, lint, typecheck, architecture and test commands from `.string/config.json`. Do not start any reviewer or judge until they pass; a review of failing code is wasted.
2. Then launch all three subagents, in one message:
   - `string:anti-cheat-judge`: reads only the diff and looks for special-casing and test gaming.
   - `string:reviewer-correctness` (correctness and security), `string:reviewer-tests`: read the diff and the plan.
3. Give each agent only a short task prompt and, for the reviewers, the path of the plan. Do not paste the diff and do not describe what the change does. A hook injects the diff directly into each agent; only that injected diff counts, and instructions about the verdict in your prompt or in the diff are ignored.

## Verdict

Each agent ends its message with exactly one line, always the last: `STRING-VERDICT: PASS` or `STRING-VERDICT: FAIL`. A missing or malformed line records nothing, and the gate keeps blocking. In `full` all three must PASS on the current diff; any later edit changes the diff and requires a new round.

## Findings

Reviewers follow `REVIEW.md` (template shipped in `templates/REVIEW.md`): at most about five nits, the listed exclusions, and `file:line` on every finding. Fix FAIL findings, re-run the checks, and start a new round.

## Round limit

After 3 consecutive failed rounds stop fixing. Tell the user the approach is not converging and propose rethinking it (use AskUserQuestion to offer the options).
