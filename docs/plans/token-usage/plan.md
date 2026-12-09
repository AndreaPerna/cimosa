# Token usage: plan

Status: stopped after the pilot (2026-12-09). The user chose not to run the comparison and the experiments: the pilot used about 21M tokens, and the rest of the plan was estimated at about 110M (about 42M in a reduced form). Results in `results.md`.

Read `research.md` and `design.md` first. Start from commit f45438e or later. Runs use the user's Claude login and its limits: **every step marked RUNS needs a yes from the user right before it, with the number of runs.**

## Acceptance criteria

- The four configs are measured on the same three tasks, main model and CLI version.
- One table gives total tokens per solved task with the four token types, and no money.
- Every experiment has a result: kept, rejected or not proven, with its numbers.
- `node --test tests/hooks` and `node --test eval/tests` pass after every step.

## 1. Diagnosis of existing sessions

- [x] 1.1 `eval/session-usage.js`: tokens by cause from local transcripts, deduplicated by message id, with a small fixture test. Numbers only in the output.
- [x] 1.2 Run it on the Cimosa sessions and add the totals to `research.md`, without project names. If the causes that A, B and C act on are under 10% of the tokens, or a larger cause that Cimosa controls is not covered, discuss the experiments with the user before going on. Result: A, B and C covered about 3%; the user replaced them with D and E.

## 2. Harness

- [x] 2.1 RUNS (up to 4, Haiku). Go/no-go: does `--resume` keep the session id and the plugin state, and can `claude -p` wait for background subagents? Record both in `eval/README.md`. If `--resume` does not work, the tasks need a single prompt; if waiting does not work, Synapsys cannot be measured. In both cases ask the user before going on. Result: both work (V11, V15 and V16 in `eval/README.md`).
- [x] 2.2 `followUps` in `task.json`: validation, `--resume` calls, tokens and blocks summed over the prompts. Test with the fake `claude`, including several `result` events.
- [x] 2.3 Apply the waiting method to every config, or mark runs that end with running subagents as `invalid`.
- [x] 2.4 `synapsys` config with `--plugin-path`: own campaign, recorded commit, refusal of uncommitted changes, isolation check. Tests for each refusal.
- [x] 2.5 Record in `result.json` the refused tool calls (`permission_denials`), main calls, largest main context (input + cache read + cache creation of one call) the tokens and calls of each reviewer launch, and the tokens of shell output in the main session (`analyzeSession`).
- [x] 2.6 `eval/token-table.js`: one table for several campaigns, with the compatibility checks and "n/a" when nothing is solved.

## 3. Tasks

- [x] 3.1 `c1-feature-reservations`, three prompts.
- [x] 3.2 `c2-bug-ledger`, two prompts.
- [x] 3.3 `c3-refactor-pipeline`, two prompts.

For each: `node eval/validate-tasks.js <id>` passes, the hidden tests use only what `SPEC.md` states, `maxTurns` is 150, `timeoutMin` is 60, and the allowed commands are the same for all configs.

## 4. Pilot

- [x] 4.1 RUNS (12). One repetition of every config, started with `--reps 3` so that it can be continued:

  ```
  node eval/run.js --configs none --model claude-opus-5-5 --tasks <c1,c2,c3> --reps 3 --max-runs 3
  node eval/run.js --configs lite,full --ref <start> --model claude-opus-5-5 --tasks <c1,c2,c3> --reps 3 --max-runs 6
  node eval/run.js --configs synapsys --plugin-path <Synapsys>/src/claude --model claude-opus-5-5 --tasks <c1,c2,c3> --reps 3 --max-runs 3
  ```

- [x] 4.2 Read every transcript. Fix the harness or the task when a run failed for refused commands, an unclear `SPEC.md` or cut-off subagents. Replace a task that no config solves, or that `none` solves in fewer than 10 calls. A changed task or harness means a new pilot for all configs.
- [x] 4.3 Show the user the pilot table and the expected tokens of the next step.

## 5. Comparison

- [ ] 5.1 RUNS (24). Continue the three campaigns with `--resume`, with the same parameters and without `--max-runs`.
- [ ] 5.2 Write the table and its reading in `results.md`, with the noise threshold for the experiments.

## 6. Experiments on `full`

Same start commit, tasks, model and CLI version as step 5. If the CLI was updated, measure `full` again first. Each experiment starts from failing hook tests and updates `docs/reference.md`, accepted risks included.

- [ ] 6.1 D, reviewers read the diff once: implementation on branch `tokens-d`.
- [ ] 6.2 E, shorter shell output: implementation on branch `tokens-e`.
- [ ] 6.3 RUNS (21: 9 per experiment plus 3 of control). Apply the keep rule of `design.md` and record every result in `results.md`.
- [ ] 6.4 If both are kept, combine them. RUNS (9) and apply the keep rule again.

## 7. Close

- [ ] 7.1 Show the results to the user, who decides what to merge.
- [ ] 7.2 Merge what was approved. The release is separate, with `/cimosa:release`.

Runs on complex tasks: 36 for the comparison, up to 30 for the experiments.
