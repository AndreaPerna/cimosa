Status: approved

# Plan: rewrite the test suite as a pyramid

## Goal

`tests/hooks` and `eval/tests` keep every behavior they check today, each covered once at the unit level, mostly in-process, and both suites together run in under 30 s on Windows (today: 4m29s + 35 s).

Research, with the per-file time baseline: [research.md](research.md). Design: [design.md](design.md).

## Decisions

- **D1 Scope** (S1, S10): rewrite `tests/hooks` and `eval/tests`. `skills/security-audit` tests are already fast unit tests: they are not touched and do not join the combined command. Instead: rewrite them too.
- **D2 In-process hooks** (S3, S4, S5, S8): a hook script exports `run(input, context)` and starts itself only when `require.main === module`, but only where its decision logic is in the script body; scripts that only forward to `lib/` (post-handback, subagent-stop and similar) stay as they are and are tested through `lib/`. Instead: test `lib/` only, which leaves the logic in the bodies of stop.js, pre-file.js and turn-start.js reachable only by spawning.
- **D3 Real git, few repos** (S6, S7): real git only in the integration tests of `lib/state.js`; the gate decision is tested on in-memory data. No mock of git. Instead: a shared template repo, or a fake git everywhere.
- **D4 Case tables, no dependencies** (S4, S5): rules are tested with `node:test` tables. The rows are the cases today's tests check; `lib/bash-tokenizer.js`, which has no direct test, gets rows from the commands today's pre-bash tests use. No new behavior is specified. Instead: fast-check as a devDependency, or a hand-made generator.
- **D5 Time budget** (S11): both suites together under 30 s wall time on Windows, the median of 3 runs of the combined command. Revised by the user during S8: fidelity to the old tests comes first; the time is measured and reported, and may exceed 60 s rather than weaken any test. It is an acceptance criterion of this plan, not a CI gate. Instead: 10 s or 60 s.
- **D6 Real kill tests with short timeouts** (S7, S10): one real test per kill path. The short timeout is passed as a function argument to the code that already takes one (`lib/command-runner.js`, eval run-one and campaign options), called in process; the child is a stub script that hangs, not a hook. No environment variable or config key is added. Instead: a fake clock only.
- **D7 Coverage map first** (S1, S4, S5, S6, S7, S8, S10): a behavior-to-test map is written before any test is deleted. Each behavior has exactly one unit or integration test that owns it; smoke tests (S2) and the kill tests may check a behavior again. Instead: rely on the reviewer alone.
- **D8 Both suites in CI** (S11): `node --test tests/hooks eval/tests` in CI and in `commands.test`; the duplicate release check goes. Instead: leave eval/tests in the release checks only. Revised by the user in S11: eval stays out of commands.test and CI, so the release check `node --test eval/tests` stays and is not a duplicate.
- **D9 Config states tested once** (S4, S5): loading and the absent/invalid/lite/full fallbacks are tested in the config tests; the rule tests take a config object and do not repeat the matrix per state. Instead: keep the 4x matrix.
- **D10 Layers as folders** (S2, S9, S10, S11): tests live in `unit/`, `integration/` and `smoke/` under `tests/hooks` and `eval/tests`; a unit file uses neither `child_process` nor git, directly or through a helper. The 80% share is the count of `unit/` tests over the total, from the `node --test` summary of each folder. Instead: a naming convention.

## Risks

- **R1 Gate tied to git** (S7): if the stop gate cannot decide from in-memory data, S7 first extracts the smallest pure decision function from `stop.js`/`lib/state.js`, checked by the existing gate tests and the stop smoke test before any gate test is replaced.
- **R2 Shared process state** (S3): `run` must not call `process.exit`, read global `process.cwd()`/env or keep module-level state between calls; `run` takes cwd and env through `context`, and only the self-start wrapper reads stdin, writes and exits.
- **R3 Lost coverage** (S4, S5, S6, S7, S8, S10): limited by D7; the tests reviewer checks each step's diff against `coverage.md`.
- **R4 Timing differs by OS** (S11): the budget is measured on Windows, the slowest platform for spawn and git; CI runs on all three.
- **R5 Flaky kill tests** (S7, S10): short timeouts on a loaded CI runner; the stub child hangs forever, so the assertion checks that it was killed and the outcome reported, not the duration.
- **R6 Crash behavior moves to the wrapper** (S2, S3): if a hook today fails closed when its body throws or stdin is invalid, the wrapper must do the same. S2 pins today's exit code and output for a crash and for invalid stdin before S3 touches the scripts.
- **R7 Paths and cwd on Windows** (S3, S5): a hook that used the process cwd now uses `context.cwd`; path normalization differences show only in a real spawn. The smoke tests run from a temp project with a Windows-style path, and CI runs them on all three systems.
- **R8 eval/tests in CI** (S10, S11): eval tests may depend on the local platform; S10 runs them on the three CI systems through the branch CI before S11 makes them part of `commands.test`.

## Acceptance criteria

- `node --test tests/hooks eval/tests` passes on Windows, median of 3 runs under 30 s, with the output in the final report.
- Every row of `coverage.md` names the one unit or integration test that owns it, and every old test is accounted for.
- At least 80% of the tests are in `unit/` folders (D10).
- Exactly one smoke test per hook script that keeps a self-start wrapper, covering the stdin/stdout contract, the exit code, and the crash path.
- CI is green on Windows, Ubuntu and macOS.

## Order

S1 blocks everything. S2 comes before S3. S4, S5 and S8 need S3. S7 needs S6's helper. S9 checks S2-S8. S10 is independent of S2-S9. S11 is last.

## Steps

- [x] **S1 Coverage map** (docs): list every behavior the current tests check.
  `docs/plans/test-rewrite/coverage.md`: one row per behavior, its current test(s), the new owning test (filled in later). Closed when every `test(` in both suites appears in it.
- [x] **S2 Smoke tests first** (test): `tests/hooks/smoke/`, one real spawn per hook script.
  Pins today's stdin/stdout contract, exit codes, crash and invalid-stdin behavior (R6). Closed when they pass against today's scripts.
- [x] **S3 Export run from hook scripts** (logic): the scripts with logic in their body export `run(input, context)` (D2, R2).
  No behavior change. Closed when the smoke tests and the current suite pass unchanged.
- [x] **S4 Bash rules as unit tables** (test): `lib/bash-tokenizer.js`, `lib/command-rules.js` and pre-bash `run` tested in process.
  Replaces `pre-bash.test.js`, `bash-syntax.test.js`, `gh-rules.test.js`; config fallbacks in `config.test.js` (D9). Closed when the pre-bash rows of `coverage.md` name new tests and the old files are gone.
- [x] **S5 File rules in process** (test): pre-file `run` tested with one table of tool x path.
  Closed as S4 for the pre-file rows.
- [x] **S6 State integration** (test): `lib/state.js` git tests in `integration/`, with one shared helper; unit tests for `verdicts.js` and `review-agents.js`.
  `tests/hooks/helpers.js` holds the temp dir and git repo helpers. Closed when the state rows are owned and no test file defines its own git helper.
- [x] **S7 Gate and stop** (logic, test): replace `review-gate.test.js` and `stop.test.js`.
  R1 refactor first if needed. New files: `unit/gate-decision.test.js` (verdicts, failed rounds, exemptions, missing reviewers), `unit/verdict-parsing.test.js` (subagent-stop and handback lines), `unit/stop-checks.test.js` (which commands run and how results are reported), `integration/stop-kill.test.js` (D6). Closed when the gate and stop rows are owned.
- [x] **S8 Other hooks in process** (test): turn-start, session-start, post-edit, pre-agent, subagent-start, io, scripts.
  post-edit odd file names as a table on argument building, plus the one real formatter run in smoke. `scripts.test.js` goes, replaced by S2. plan-preview, study and skills tests (the "S8 extra" rows) are only moved into the layer folders, their spawns into `smoke/`; their content is not rewritten. Closed as S4 for these rows.
- [x] **S9 Hook suite check** (test): no file outside `smoke/` and `integration/` spawns a process or uses git.
  Closed when a grep for `child_process` and the helpers' git functions in `unit/` finds nothing, and `node --test tests/hooks` passes.
- [x] **S10 eval/tests** (test): move to the folders of D10, split multi-check tests, lower the kill timeouts (D6).
  Closed when the eval rows are owned and the branch CI passes `node --test eval/tests` on the three systems (R8).
  The CI criterion was replaced by the S11 decision: eval tests are not run in CI.
- [x] **S11 CI, config and docs** (config): CI, `.cimosa/config.json` `commands.test` and release checks, README and `docs/reference.md` use `node --test tests/hooks eval/tests`.
  Closed when the acceptance criteria hold, with the 3 timed runs and the unit share in the report.
  User decision: eval tests stay out of `commands.test` and CI (both keep `node --test tests/hooks`); the timing runs were dropped.
