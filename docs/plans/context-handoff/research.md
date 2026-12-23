# Context handoff: research

## How often it matters

Local transcripts, October to 23 December 2026: 25 compactions in 18 sessions, 23 of them automatic, usually at about 370k tokens. In this repository and its worktrees, 4 sessions out of 15 were compacted and 11 went over 150k tokens. Some may be older than the coordinator model. We have no proof that a compaction caused a mistake: the risk is deduced from what is kept only in context.

## What survives today

- On disk, so safe: `base-sha`, review verdicts, the approved plan and its ticks.
- Only in context: the last needle report (every new brief needs it, `skills/plan-workflow/SKILL.md` step 6), the findings of the reviewers (only PASS or FAIL is stored), the approval of a reproducing test outside a plan, the step in progress.
- `session-start.js` runs again after a compaction, but adds only the general rules.

## What Claude Code offers

- `PreCompact`: with exit 0, stdout becomes instructions for the summary, up to 10,000 characters, for manual and automatic compactions ([hooks](https://code.claude.com/docs/en/hooks)).
- The docs do not say how this combines with `/compact <text>`. Tried on 2.1.355 with a scratch hook and one manual compaction: the summary had both the marker from the hook and the one from the user. It also works with `claude -p "/compact" --resume <id>`.
- Not tried: an automatic compaction, and the minimum version. Cimosa asks for 2.1.295 or later.
- Ordinary hooks get no context usage and have no documented way to start `/compact` or `/clear`.
- The official advice is to implement a written spec in a fresh session ([best practices](https://code.claude.com/docs/en/best-practices)).

## What the change touches

- `hooks/hooks.json`, and the test that pins its exact list: `tests/hooks/unit/hooks-json.test.js` (HJ-02).
- `lib/io.js`: `runHook` and `emit` always print JSON, so plain text needs `process.stdout.write`.
- `skills/plan-workflow/SKILL.md`: the resume rule in the introduction, step 5, and the paragraph that says not to end the turn. Two tests read its first two `markdown` blocks, so no new block goes before them.
- `docs/reference.md`: plan preview and accepted risks. The changelog is written by `/cimosa:release`.
- No hook parses the approval. Ending a turn with only plan files changed runs no checks.
