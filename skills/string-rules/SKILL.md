---
name: string-rules
description: Core development rules of the string plugin. Use when starting non-trivial work in a project that uses string, or when unsure which rules apply at the current level.
---

# string rules

Levels: `lite` = guidance plus security blocks; `full` = also formatter, lint/typecheck/architecture/test checks at the end, and mandatory review (except when only documents or exempt config files changed, see `string:review`). Switch with `/string:level <lite|full>`; the level lives in `.string/config.json`.

## Always

- Minimal change: follow the ponytail plugin. Do not restate its rules here.
- Non-trivial feature: research, plan, implement (`string:plan-workflow`). Small fixes skip the plan.
- Bug or behavior change: a failing test first (`string:test-first`).
- One writer. Subagents only research and review; they never edit.
- Never add `Co-Authored-By` or any AI attribution to commits or PRs. Use the user's git identity.
- Hooks block destructive commands, sensitive files (`.env`, keys, credentials, `.git/`), publish/deploy and destructive GitHub MCP calls. Do not look for ways around a block; report it.
- A skill from outside this plugin is read in full before it is installed or followed.

## Done means

- In `full`: the configured lint, typecheck, architecture and test commands pass, and your final message names the test command and shows its output.
- Then review (`string:review`), unless only the documents and config files listed there changed since the last passed review. In `lite` run it when the change is risky.
