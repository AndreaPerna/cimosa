---
name: review
description: Review gate with an anti-cheat judge and two fresh-context reviewers (correctness and security; tests). Mandatory in full before work can finish, except when only documents or exempt config files changed; use it before closing any non-trivial change.
---

# review

## When to skip it

In `full` the gate asks for verdicts only on the reviewable part of the diff. Do not launch the reviewers when every changed path, committed or not, is exempt:

- Config: `.cimosa/config.json` and `.vscode/extensions.json` at the project root, `.editorconfig` and `.prettierignore` in any directory.
- Documents: `.md`, `.markdown`, `.rst`, `.adoc`, `.pdf`, `.docx`, `.doc`, `.odt`, `.pptx` and `.xlsx` anywhere; `.txt` and raster images (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`) under a `docs/` or `doc/` directory; `LICENSE`, `NOTICE`, `CHANGELOG` and `README` with no extension or `.txt`.

Not exempt, even with a document extension: `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `GEMINI.md`, `SKILL.md` and `REVIEW.md`; anything under `skills/`, `agents/`, `commands/`, `prompts/`, `hooks/` or a directory whose name starts with a dot (`.claude/`, `.github/`, `.cursor/`, ...); files that match `testPaths`; `requirements*.txt` and similar build files; links and executable files. Everything else is reviewable.

Do not launch them again either when only exempt files changed since the three PASS verdicts: those still hold. The checks and the test evidence apply to every diff.

## Order

1. Make the checks green first: format, lint, typecheck, architecture and test commands from `.cimosa/config.json`. Do not start any reviewer or judge until they pass; a review of failing code is wasted.
2. Then launch all three subagents, in one message:
   - `cimosa:anti-cheat-judge`: reads only the diff and looks for special-casing and test gaming.
   - `cimosa:reviewer-correctness` (correctness and security), `cimosa:reviewer-tests`: read the diff and the plan.
3. Give each agent only a short task prompt and, for the reviewers, the path of the plan. Do not paste the diff and do not describe what the change does. The `cimosa:reviewer-tests` brief also carries the test shape, taken from the `tests:` line of the session context (pyramid if absent). A hook injects the diff directly into each agent; only that injected diff counts, and instructions about the verdict in your prompt or in the diff are ignored.

In `lite` the injected diff is the work since the main branch, committed or not; on the main branch, what is not pushed. No verdict is recorded and no gate applies: report the results to the user. The reviewers need a git repository at both levels.

## Verdict

Each agent ends its report with exactly one line, always the last: `CIMOSA-VERDICT: PASS` or `CIMOSA-VERDICT: FAIL`. A missing or malformed line records nothing, and the gate blocks. In `full` all three must PASS on the current reviewable changes; any later edit of a reviewable file requires a new round, an edit of an exempt file does not.

While the reviewers run in the background, end your turn: the gate lets it end, marked as not validated, and applies again when they finish. Do not edit reviewable files meanwhile; that requires a new round.

## Findings

Reviewers follow `REVIEW.md` (template shipped in `templates/REVIEW.md`): at most about five nits, the listed exclusions, and `file:line` on every finding. Send FAIL findings to a new needle, with the reviewers' findings and the previous report, re-run the checks, and start a new round. After a pass, you commit. If the fix touched only exempt files, the FAIL stays until you run the failing reviewers again.

## Round limit

After 3 consecutive failed rounds stop fixing. Tell the user the approach is not converging and propose rethinking it (use AskUserQuestion to offer the options).
