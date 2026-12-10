# Coordinator: design

## Goal

The main session becomes a coordinator. It understands the request, asks the user, decides, writes briefs by goal, launches the needle and the reviewers, and reads only their reports, the diff and the documents. It neither reads nor writes project code (D1). The needle investigates and writes in one context (D2). The aim is fewer tokens on the main model without solving fewer tasks. Evidence is in `research.md`.

## Roles

| Who | Model | Does | Does not |
|---|---|---|---|
| Coordinator (main session) | Opus | Reads the request, documents, plans, `git status`, `git diff --stat` and reports; asks the user; writes briefs and documents; launches agents; copies the test evidence into its final message | Read, Grep, `cat` or edit project code; run the tests to see their output |
| `cimosa:needle` | Sonnet | Reads the code, finds the cause, changes code and tests, runs tests and checks, commits on request, reports | Launch agents, ask the user, widen the task |
| Reviewers and judge | Sonnet | As today | |
| `Explore` (built into Claude Code) | set by Claude Code, not verified | Answers questions about the code that need no change | Edit |

## Brief by goal (D2)

The coordinator does not tell the needle where the bug is: it does not know. The brief says:

1. **Goal:** the request in the user's words, or the symptom.
2. **Constraints:** from the spec, the plan or the user; what must not change.
3. **Done when:** the tests that must pass, the test command, whether a failing test comes first (`cimosa:test-first`), whether to commit.

The needle reads what it needs, investigates, changes the code and reports in this order: cause found (for a bug), files changed, test command with its summary lines, open questions. A decision of design or scope goes back as a question.

For a correction or a follow-up the coordinator continues the same needle with a message, so the needle keeps the code it has already read.

## Reads denied to the coordinator (D1)

The main session is the caller without `agent_type` in the hook input, as for the write rule (R5).

- **File tools.** `pre-file.js` extends the write rule to Read: documents and exempt config files (`SPEC.md`, `README.md`, plans, `.cimosa/config.json`) and files outside the project stay readable, code and tests do not. Any Grep inside the project is denied unless its path is an exempt file: a directory such as `src/` or the root, and a Grep with no path (which searches the working directory), whatever its glob or type filter. Glob stays allowed and keeps its sensitive-path check: it returns names only, which helps to write a brief.
- **Shell.** `pre-bash.js` already knows the commands that read files (`FILE_READER_COMMANDS` in `command-rules.js`, used for sensitive files). For the main session it denies them when they name a non-exempt project file. `git status`, `git diff` and test commands stay allowed. `node -e` and scripts can still read (R1).
- **Reason.** "Cimosa: the coordinator does not read code. Ask the cimosa:needle subagent, which reads and changes it."

The coordinator looks at changes with `git diff --stat` and opens the full diff only when the report leaves a question: the reviewers read the whole diff anyway.

## Test evidence (D3)

The final message keeps the test command and its output, but the coordinator takes them from the needle's report instead of running the tests, at every level. In `full` the Stop hook runs the test command at the end anyway, so the guarantee does not depend on who ran it; in `lite` nothing verifies it (R4). The Stop message that asks for the evidence says to copy it from the needle's report.

## Rules and skills

Before the measured run (S3, S4):

- `agents/needle.md`: it investigates before it changes; the report starts with the cause found.
- `cimosa-rules` and `CORE_RULES`: the coordinator role, the brief by goal, `Explore` for questions, `git diff --stat` first, the evidence from the needle's report.

After the run, only if it is kept (S6, D4): `test-first`, `review`, `plan-workflow` (the coordinator asks the needle to prove a test fails on the old code; findings go to the same needle), `docs/reference.md` with R1-R5, changelog.

## Measure (D4)

One `full` run on `c2-bug-ledger`, Opus 5.5, at the commit of S4, against the pilot (1.53M total, 1.39M Opus) and the 0.4.0 run (2.09M, 1.62M Opus). All three are single runs: the comparison is an indication, not a proof.

- **Solved:** the eval's criterion, all hidden tests passing, and no run flagged as cheating (`cheatFinal`).
- **Worth keeping:** solved, and Opus tokens under 50% of the pilot's (0.70M). The total and the Sonnet tokens are reported, split by role, but they are not a threshold: the needle's investigation moves tokens from Opus to Sonnet.
- **Transcript checks:** the coordinator reads no source file by any route, `node -e` included; the needle investigates; the needle's Reads are not denied (the real hook payload carries its `agent_type`); the evidence is copied from the report.

A near miss or a failed check goes to the user with the numbers; nothing is released before that.

## Out of scope

A separate research agent, blocking shell reads, Synapsys-style hash-anchored editing, a Sonnet main session.
