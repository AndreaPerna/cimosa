# Coordinator: research

## Goal

The main session (Opus) becomes a coordinator: it understands the request, decides, writes briefs, launches agents and reads only their reports and the diff. It neither reads nor writes code. Reading, investigating and writing go to Sonnet subagents. The aim is fewer tokens, above all on Opus.

## What the needle measurement showed

`docs/plans/needle/results.md`, one `full` run on `c2-bug-ledger` with Cimosa 0.4.0 against the pilot without the needle:

| | Pilot | Needle (0.4.0) |
|---|---|---|
| Total | 1.53M | 2.09M |
| Opus | 1.39M | 1.62M |
| Main calls | 30 | 31 |
| Shell output in the main session | 93,759 | 260,439 |
| Stop blocks | 0 | 4 |

- Opus still read every source file with `cat`, ran the tests and investigated with `node -e`. The needle only wrote. Reading is what fills the main context, so moving only the writing saved nothing.
- Opus checked each version of the needle's test itself, running it on the old code. Three corrections to the same needle.
- Two Stop blocks were "the final message must report the test command and its output": the rule asks the main session for test evidence, so it ran the tests itself.
- In the pilot, Synapsys on the same task: 5 main calls, 22,000 token main context, 0.66M total, one Sonnet writer that investigated and wrote in one context.

## Current state (Cimosa 0.4.0)

- `pre-file.js` denies the main session's edits of project files except documents and exempt config. Reads are not limited.
- `agents/needle.md`: Sonnet, writes, runs commands, commits on request, no Agent and no AskUserQuestion. Its brief today is detailed: "goal, files to change or read first, constraints, tests that must pass, whether to commit, what not to touch".
- Rules: `skills/cimosa-rules/SKILL.md` and `CORE_RULES` in `session-start.js` say the main session plans, briefs and checks; nothing says it must not read code or run tests.
- "Done means" in `cimosa-rules` and the Stop hook of `full`: "your final message names the test command and shows its output". This pushes the main session to run the tests itself.
- Claude Code has a built-in read-only `Explore` agent for searches across many files. Cimosa does not mention it.
- `design-reviewer`, `anti-cheat-judge`, `reviewer-correctness`, `reviewer-tests`: read-only, Sonnet.

## Enforcement options for "the coordinator does not read code"

- **Rule only.** Cheapest. The measurement shows Opus does not follow guidance it finds inconvenient: it tried to write by shell and Edit before delegating.
- **File hook on reads.** `pre-file.js` can deny Read, Grep and Glob of project code to the main session, as it does for edits. Documents (plans, `SPEC.md`, `README.md`) stay readable. Does not cover `cat` in the shell.
- **Shell hook.** `pre-bash.js` would need to recognise reads (`cat`, `head`, `type`, `Get-Content`, `sed -n`, `node -e` with `readFileSync`...): an open list, easy to get around, and it would also block legitimate `git diff` reading. Not reliable.

## Test evidence

The Stop hook already runs the configured test command at the end in `full`, whatever the final message says. The final-message evidence is a rule for the reader. If the needle reports the test command and its output, the coordinator can copy them into its final message without running the tests.

## Open questions

1. Who investigates: the needle in the same context as the writing, or a separate read-only researcher?
2. How far the main session is kept away from code: rule only, or the file hook on reads too?
3. Test evidence in the final message: copied from the needle's report, or kept as today?
4. The measurement: one run on `c2-bug-ledger` against the pilot and the 0.4.0 run.
