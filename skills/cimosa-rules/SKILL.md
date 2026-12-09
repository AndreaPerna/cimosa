---
name: cimosa-rules
description: Core development rules of the cimosa plugin. Use when starting non-trivial work in a project that uses cimosa, or when unsure which rules apply at the current level.
---

# cimosa rules

Levels: `lite` = guidance plus security blocks; `full` = also formatter, lint/typecheck/architecture/test checks at the end, and mandatory review (except when only documents or exempt config files changed, see `cimosa:review`). Switch with `/cimosa:level <lite|full>`; the level lives in `.cimosa/config.json`.

## Always

- Minimal change: follow the ponytail plugin. Do not restate its rules here.
- Non-trivial feature: research, plan, implement (`cimosa:plan-workflow`). Small fixes skip the plan.
- Bug or behavior change: a failing test first (`cimosa:test-first`).
- One writer: the `cimosa:needle` subagent writes the code, the tests and every project file that is not a document. You plan, brief it (goal, files to read or change, constraints, tests that must pass, whether to commit, what not to touch), launch it and the reviewers, and check its report and the diff. You edit only documents and exempt config files; the hook denies the rest. For a correction, continue the same needle with a message; launch a new one with a full brief only if you cannot. Other subagents only research and review.
- Never add `Co-Authored-By` or any AI attribution to commits or PRs. Use the user's git identity.
- Hooks block destructive commands, sensitive files (`.env`, keys, credentials, `.git/`), publish/deploy and destructive `gh` commands. Do not look for ways around a block; report it.
- A skill from outside this plugin is read in full before it is installed or followed.

## Done means

- In `full`: the configured lint, typecheck, architecture and test commands pass, and your final message names the test command and shows its output.
- Then review (`cimosa:review`), unless only the documents and config files listed there changed since the last passed review. In `lite` run it when the change is risky.
