# Coordinator: plan

Status: approved (2026-12-10)

Read `research.md` and `design.md` first. Steps marked RUNS need a yes from the user right before, with the number of runs.

## Goal

The main session coordinates and does not read or write project code; the needle investigates and writes. Fewer tokens on the main model, same solved tasks.

## Decisions

- **D1 Code reads denied to the coordinator** (S1, S2): with no `agent_type` in the hook input, `pre-file.js` denies Read of non-exempt project files and any Grep inside the project unless its path is an exempt file; `pre-bash.js` denies the commands of `FILE_READER_COMMANDS` that name a non-exempt project file. Glob, `git status` and `git diff` stay allowed. Instead: a rule only, or a full shell read block.
- **D2 Needle investigates and writes** (S3, S4): briefs by goal; one context reads and changes the code; `Explore` for questions that need no change. Instead: a separate read-only research agent, which would make the files be read twice.
- **D3 Evidence from the needle's report, at every level** (S4): the coordinator copies the test command and its summary lines from the report. In `full` the Stop hook runs the tests anyway; in `lite` nobody checks (R4). Instead: the coordinator runs the tests itself.
- **D4 One measured run before the docs** (S5, S6): skills, reference and changelog wait for the result. Instead: all text first, then the run.

## Risks

- **R1 Other ways to read** (S2, S5): `node -e`, scripts and unknown readers still read code. Limited by the rule; the measured run's transcript is checked for them.
- **R2 Self-checked tests** (S3): the coordinator no longer runs a test on the old code itself. Limited by the needle's test-first report and by `reviewer-tests`, which checks that the tests fail without the change; a weak test can still pass, which would show as fewer solved tasks.
- **R3 Wide searches** (S3): a thin goal can make the needle read more. Limited by the brief's constraints and by continuing the same needle; measured as Sonnet tokens per run, with no limit.
- **R4 Evidence not verified in `lite`** (S4): the needle's report could be wrong and nothing runs the tests at the end. Accepted: `lite` never verified the evidence.
- **R5 Main session started as an agent** (S1): with `claude --agent` the main thread has an `agent_type` and is not restricted. Accepted and documented.

## Acceptance criteria

- The main session can read documents, exempt config files and files outside the project, list names with Glob, and run `git status` and `git diff`; Read, Grep and the known shell readers of project code are denied, with a reason that says to ask the needle.
- Subagents read code as today; this is checked with the real hook payloads of the measured run.
- `node --test tests/hooks` and `node --test eval/tests` pass after every code step.
- The measured run is recorded in `results.md` against the pilot and the 0.4.0 run.

## Steps

- [x] **S1 Deny file-tool reads of code** (security): `pre-file.js` as in D1.
  Failing tests first in `tests/hooks/pre-file.test.js`, at `lite` and `full`: for the main session, Read of code, a test, `package.json`, `CLAUDE.md` denied; Grep with the project root, `src/`, no path, or a `*.md` glob and no path denied; Read and Grep of `SPEC.md`, `README.md`, a plan, `.cimosa/config.json` and a file outside the project allowed; Glob unchanged. `cimosa:needle`, `Explore` and `general-purpose` unchanged; the reviewers' diff file rule unchanged. Commit.
- [x] **S2 Deny shell reads of code** (security): `pre-bash.js` denies the commands of `FILE_READER_COMMANDS` that name a non-exempt project file, for the main session only.
  Failing tests first in `tests/hooks/pre-bash.test.js`: `cat src/a.js`, `head -n 5 tests/a.test.js`, `Get-Content src/a.js` denied for the main session; `cat README.md`, `git diff`, `git status`, `node --test tests/` allowed; the same commands allowed for `cimosa:needle`. Commit.
- [x] **S3 Needle investigates first** (config): `agents/needle.md` takes briefs by goal, investigates before changing, and reports the cause found, the files changed, the test command with its summary lines, and open questions.
  Update the agent test in `tests/hooks/skills.test.js`. Commit.
- [x] **S4 Coordinator rules** (config): `cimosa-rules` and `CORE_RULES` in `session-start.js` describe the coordinator, the brief by goal, `Explore` for questions, `git diff --stat` before the full diff, and the evidence from the report; the Stop message about missing evidence says to copy it from the needle's report.
  Check the headroom of the `CORE_RULES` length test first; update the tests that check these texts. Commit.
- [ ] **S5 Measured run** (test): dry run first, then RUNS (1) `node eval/run.js --configs full --ref <commit of S4> --model claude-opus-5-5 --tasks c2-bug-ledger --reps 1`.
  Read the transcript for every check under "Measure" in `design.md`; record it in `results.md` with the pilot and the 0.4.0 run. Commit.
- [ ] **S6 Decide and document** (docs): show the result to the user. If it meets the thresholds, on a yes update `test-first`, `review`, `plan-workflow`, `docs/reference.md` with R1-R5, and the changelog, then merge and release with `/cimosa:release`. Otherwise stop and discuss what to revert.
