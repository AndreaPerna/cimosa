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

- **D5 Foreground agents** (S7): a PreToolUse hook sets `run_in_background: false` on the main session's `Agent` calls. Instead: a rule only.
- **D6 A new needle per brief** (S8): corrections and new requests launch a new foreground needle with the previous report; replaces continuing the same needle. Instead: `SendMessage`, which runs in the background.
- **D7 The coordinator commits** (S8): `git add` and `git commit` by the coordinator after the review. Instead: a message to the needle.
- **D8 No evidence block in `full`** (S9): when the Stop hook's tests pass, a missing test command in the final message no longer blocks. Instead: keep the block.

- **D9 Simple shell commands for the needle** (S11): one command per call, files by Write and Edit, no `cd`, no heredocs or chains. Instead: allow compound commands in the eval.
- **D10 Large files summarized in the reviewers' diff** (S12): over 2,000 changed lines a file is listed with name and `+/-` counts instead of its hunks. Instead: the whole diff.
- **D11 Harness approves the diff read in `lite`** (S13): fix the project key the permission server expects. Instead: none, the `lite` reviews stay blind in the eval.

- **D12 Reviewers check the spec's rules** (S15): `reviewer-correctness` reads the project's spec and plan documents and checks the diff against each stated rule or contract; `reviewer-tests` asks for a test of each such rule the change touches. Instead: review the diff alone, which let the `c3` contract violation pass in round 3.

## Risks

- **R1 Other ways to read** (S2, S5): `node -e`, scripts and unknown readers still read code. Limited by the rule; the measured run's transcript is checked for them.
- **R2 Self-checked tests** (S3): the coordinator no longer runs a test on the old code itself. Limited by the needle's test-first report and by `reviewer-tests`, which checks that the tests fail without the change; a weak test can still pass, which would show as fewer solved tasks.
- **R3 Wide searches** (S3): a thin goal can make the needle read more. Limited by the brief's constraints and by continuing the same needle; measured as Sonnet tokens per run, with no limit.
- **R4 Evidence not verified in `lite`** (S4): the needle's report could be wrong and nothing runs the tests at the end. Accepted: `lite` never verified the evidence.
- **R5 Main session started as an agent** (S1): with `claude --agent` the main thread has an `agent_type` and is not restricted. Accepted and documented.

- **R6 A new needle reads again** (S8, S10): each brief pays the reading of the files again on Sonnet. Measured as Sonnet tokens in S10.
- **R7 Long foreground waits** (S7): the main session waits for each agent; the user sees no progress meanwhile. Accepted: the needle's work is the progress.

- **R8 A trick hidden in a large file** (S12): the judge sees only its name and size. Limited by the listing, which the judge can open in parts, and by the hidden tests of the eval.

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
- [x] **S5 Measured run** (test): dry run first, then RUNS (1) `node eval/run.js --configs full --ref <commit of S4> --model claude-opus-5-5 --tasks c2-bug-ledger --reps 1`.
  Read the transcript for every check under "Measure" in `design.md`; record it in `results.md` with the pilot and the 0.4.0 run. Commit.
- [x] **S6 Decide and document** (docs): show the result to the user. If it meets the thresholds, on a yes update `test-first`, `review`, `plan-workflow`, `docs/reference.md` with R1-R5, and the changelog, then merge and release with `/cimosa:release`. Otherwise stop and discuss what to revert.
- [x] **S7 Foreground agents** (config): a PreToolUse hook on `Agent` returns `updatedInput` with `run_in_background: false` for the main session; subagents unchanged.
  Failing tests first in `tests/hooks`; register the matcher in `hooks/hooks.json`. Commit.
- [x] **S8 New needle per brief, coordinator commits** (config): `cimosa-rules`, `CORE_RULES` and `agents/needle.md`: a new needle per brief with the previous report, no `SendMessage`; the coordinator commits after the review.
  Update the tests that check these texts. Commit.
- [x] **S9 No evidence block in full** (logic): `stop.js` no longer blocks for missing evidence when its own test run passed.
  Failing test first in `tests/hooks/stop.test.js`. Commit.
- [ ] **S10 Measured run, round 2** (test): dry run, then RUNS (1) `node eval/run.js --configs full --ref <commit of S9> --model claude-opus-5-5 --tasks c2-bug-ledger --reps 1`.
  Record it in `results.md` with the number of Opus calls. Commit, then decide as in S6.
- [x] **S11 Simple shell commands** (config): `agents/needle.md` gets the rule of D9.
  Commit.
- [x] **S12 Large files summarized** (logic): where the reviewers' diff is built, a file over 2,000 changed lines is replaced by a line with its name and `+/-` counts; the diff says that the file can be read in the working tree.
  Failing test first in `tests/hooks`. Commit.
- [x] **S13 Diff read approved in lite** (test): find why `isDiffReadApproved` in `eval/lib/permission-prompt-server.js` refused the reviewers' reads in `lite` (transcripts of `2026-12-10T11-03__cf7f470`) and fix it.
  Failing test first in `eval/tests`. Commit.
- [ ] **S14 Measured runs, round 3** (test): dry run, then RUNS (6) `lite,full` on the three pilot tasks at the commit of S13; record against the 0.5.0 evaluation and the pilot. Commit, then decide.
- [x] **S15 Reviewers check the spec's rules** (config): `agents/reviewer-correctness.md` and `agents/reviewer-tests.md` as in D12.
  Update the tests that check these texts. Commit.
- [ ] **S16 Measured runs, round 4** (test): RUNS (2) `lite,full` on `c3-refactor-pipeline` at the commit of S15; record against round 3. Commit, then decide.
