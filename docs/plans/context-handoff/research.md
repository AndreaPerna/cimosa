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

## Results of the live checks of S1

All with Claude Code 2.1.355 and a manual compaction.

- **Short session, Haiku.** The report, the finding, the approval, the step and the text of the user after `/compact` were all in the summary; with none of them in the session, nothing was invented. The same session without the hook kept everything too.
- **Session of about 50k tokens, Haiku, 4 runs each.** 16 details out of 16 in every run with the hook; without it 16, 16, 16 and 15. No real difference.
- **Copy of a real session of this repository, 367k tokens, Opus, 2 runs each.** Of 16 points of the last needle report, the summary kept 16 and 16 with the hook, 12 and 9 without. What was lost: rendering choices, a defect fixed on the way, and once part of what the needle had not checked. The summary grew from about 12,400 to about 15,300 characters.

So the hook helps in long sessions, which are those that get compacted. It is one session and two runs: it shows an effect, not its size.

## Results of the live checks of S2

Scratch projects, Sonnet, `claude -p` with the plugin loaded from this folder, one run each.

- **Reviewed, not approved:** it ran the fresh review again, then asked for the approval. `claude -p` has no question dialog, so it asked in text; the dialog itself was not seen.
- **Clean start chosen:** it wrote `Status: approved`, gave the two commands and started no step.
- **Approved, S1 committed:** it went straight to S2, without asking again.
- **Approved, S1 ticked but not committed:** it reviewed and committed S1 first, then did S2.
- **Approved, then the user changed a step in substance:** it updated the files, removed `Status: approved`, ran the fresh review and asked for the approval again, implementing nothing.

Not checked live: the question dialog with the two choices, and a folder path given in place of the topic.
