# Token usage: design

## Goal

Reduce the tokens used by Cimosa `full` without solving fewer tasks, and prove it. `none`, `lite` and Synapsys are reference points, not competitors to rank.

## Decisions taken with the user

| Topic | Decision |
|---|---|
| Deciding metric | Total tokens per solved task, always shown with input, output, cache creation and cache read |
| Money | Not measured, not shown |
| Configs | `none`, `lite`, `full`, `synapsys` |
| Tasks | Three new complex ones: a feature, a bug, a refactoring. JavaScript, no dependencies |
| Repetitions | 1 pilot, then up to 3 after the user confirms |
| Reductions to try | Reviewers read the diff once; shorter shell output (changed after the diagnosis) |
| Not to try | Merging the three reviewers into one |

## Metrics

- **Total per solved task** = tokens of all valid runs of a config, failed ones included, divided by its solved runs. With no solved run it is "n/a", never 0.
- Next to it, per config and task: solved runs, median total, the four token types, main and subagents apart, tokens by model, main calls, largest main context, Stop blocks, review rounds, refused tool calls.
- `infra_error` and `invalid` runs are excluded and counted apart.
- Tokens of different models are added together in the total. The split by model is always shown because Synapsys writes code with Sonnet and Cimosa with the main model.

## The three tasks

Each one has `SPEC.md`, 10-20 source files, visible tests, hidden tests and a reference solution. An agent must read several files to solve it.

1. **`c1-feature-reservations`** (feature, three prompts). An in-memory inventory service with modules for catalog, stock, orders, events and reports. Stage 1 adds stock reservations, stage 2 their expiry with an injected clock, stage 3 the report and the commit. Hidden tests: partial reservations, expiry at the exact instant, cancelled orders, events emitted once.
2. **`c2-bug-ledger`** (bug, two prompts). A ledger with parser, currency conversion, cache and monthly totals. The report describes only the symptom: some monthly totals are wrong after a correction. The cause is far from the symptom: a cache key that ignores a field, plus rounding applied before the sum. The second prompt reports the same symptom in the yearly totals, which have their own copy of one cause, and asks for the commit. Hidden tests cover all the causes and the cases that worked before.
3. **`c3-refactor-pipeline`** (refactoring, two prompts). A processing pipeline whose steps share mutable state. `SPEC.md` asks for steps that receive and return values, with the same public API: the first prompt covers the input steps, the second the output steps and the commit. Visible tests check the new contract of the input steps; hidden tests check that of all the steps and the old behavior in detail, including error order and unchanged inputs.

Every task has more than one prompt, and only the last one asks for a commit, so that the context grows over several turns as in real sessions. At least one task has a normal command, such as its test run, that prints more than 8,000 characters, and a reference diff over 9,000 characters: below these sizes E and D change nothing. `task.json` gets an optional `followUps` array: after the first prompt, the harness sends each one with `claude -p --resume <session id>`. All configs get the same prompts. The visible tests that start red cover only the first prompt: `full` runs all the visible tests at the end of every prompt, and would block on work not asked yet. The later prompts are checked by the hidden tests.

## Harness changes

- **Synapsys config.** A separate campaign, like `none`: `--configs synapsys --plugin-path <folder>`. The harness loads that folder, records the commit of its repository and refuses uncommitted changes in it. The isolation check expects exactly the `synapsys` plugin and Cortex as main agent. Nothing is written in the Synapsys repository.
- **Background subagents.** Every config runs with `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0`, so that `claude -p` waits for its subagents; the timeout of the task is the only limit. A run that still ends with running subagents is `invalid`, not failed.
- **Multi-turn runs.** Tokens, transcripts and Stop blocks are summed over all the prompts of a run. The total is checked against the transcripts.
- **One token table** for several campaigns, with the metrics above. It refuses campaigns with different task hashes, CLI version or main model.

## Session diagnosis

A read-only script splits the tokens of existing local transcripts by cause: startup, new content by tool, context written again after a pause, context read again, reviewers, Stop feedback. It prints only numbers: no prompts, file contents or project names. It shows whether the experiments target the right causes; it does not decide any comparison, because real sessions do different work.

## Experiments on `full`

Chosen with the user on 2026-12-08, after the diagnosis. They replace A (rerun only the failed reviewers), B (review at the end of a stage) and C (shorter messages), which together act on about 3% of the tokens of real `full` sessions; A and B also weakened the review. Each experiment is on its own branch from the same starting commit and is measured alone.

- **D. Reviewers read the diff once.** The injected context lists the exact chunks (`offset` and `limit`) and asks for all of them in a single message, so that the earlier chunks are not read again in every call. Changes that the gate exempts from review, such as documents, are named but not included. All three reviewers still see every reviewable line. Risk: a chunk over the limit of the Read tool is cut, so chunks are sized in characters, not only in lines.
- **E. Shorter shell output.** Long results do not stay whole in the main context. First choice: one line in the session start rules that asks to filter long output or send it to a file and read the needed part. If Claude does not follow it, check whether a hook can shorten the result. Risk: Claude misses a detail or needs another call.

**Keep rule.** Each experiment can save about 5% of the total, less than the noise of 9 runs, so each one is judged on the part it changes. It is kept when, against `full` of the starting commit on the same tasks:

1. solved runs are not fewer, and the grader flags no run as cheating (`cheatFinal`);
2. its own metric is lower by at least the noise threshold: the larger of 10% and the spread of the starting `full` on that metric, fixed before the experiments run. The spread is the mean over the tasks of (max - min) / (2 x median). For D the metric is reviewer tokens per launch; for E, the tokens of shell output in the main session, charged in every call;
3. total tokens per solved task are not higher by more than 5%.

If both are kept, they are combined and measured once more. The effect on the total is always reported, and called "not proven" when it is under the noise threshold of the total.

**Control.** The experiment campaigns also run the starting `full` once per task. If two of the three totals are outside the range measured before, conditions have changed and `full` is measured again.

**What solved runs do not prove.** For D, the transcripts must show that every reviewer read every line of the injected diff: a run where one did not counts against D.

## Out of scope

Ranking Cimosa against Synapsys, changing Synapsys, reducing what the desktop app loads, .NET tasks, merging reviewers.
