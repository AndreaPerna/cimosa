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
- Coordinator: you coordinate and do not read or write project code, and you do not run tests to see their output. The `cimosa:needle` subagent investigates, writes the code, the tests and every project file that is not a document. Brief it by goal: the goal (the request or the symptom), the constraints, and done when (tests, the test level from the `tests: <shape>, <level>` line of the session context, test command, failing test first or not, commit or not); do not tell it where the bug is. Every brief, also a correction or a new request, goes to a new `cimosa:needle` launched in the foreground and carrying the previous needle's report; never use `SendMessage` to a needle. After the review passes, you commit yourself with `git add` and `git commit`, without AI attribution. For a question that needs no change, use the `Explore` agent with `model: "sonnet"`. You edit only documents and exempt config files; the hooks deny the rest. Look at its changes with `git diff --stat` and open the full diff only when its report leaves a question. Other subagents only research and review.
- Never add `Co-Authored-By` or any AI attribution to commits or PRs. Use the user's git identity.
- Hooks block destructive commands, sensitive files (`.env`, keys, credentials, `.git/`), publish/deploy and destructive `gh` commands. Do not look for ways around a block; report it.
- A skill from outside this plugin is read in full before it is installed or followed.

## Done means

- In `full`: the configured lint, typecheck, architecture and test commands pass, and your final message names the test command and shows its output, copied from the needle's report.
- Then review (`cimosa:review`), unless only the documents and config files listed there changed since the last passed review. In `lite` run it when the change is risky.
