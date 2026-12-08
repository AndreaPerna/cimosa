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
| Reductions to try | Rerun only the failed reviewers; review at the end of a stage; shorter messages |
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
3. **`c3-refactor-pipeline`** (refactoring, two prompts). A processing pipeline whose steps share mutable state. `SPEC.md` asks for steps that receive and return values, with the same public API: the first prompt covers the input steps, the second the output steps and the commit. Visible tests check the new step contract; hidden tests check the old behavior in detail, including error order and unchanged inputs.

Every task has more than one prompt, and only the last one asks for a commit: "review at the end of a stage" can save nothing in a run with a single turn, and without a commit it would never review at all. `task.json` gets an optional `followUps` array: after the first prompt, the harness sends each one with `claude -p --resume <session id>`. All configs get the same prompts.

## Harness changes

- **Synapsys config.** A separate campaign, like `none`: `--configs synapsys --plugin-path <folder>`. The harness loads that folder, records the commit of its repository and refuses uncommitted changes in it. The isolation check expects exactly the `synapsys` plugin and Cortex as main agent. Nothing is written in the Synapsys repository.
- **Background subagents.** Find a way to make every config wait for its subagents, and apply it to all four. Without one, Synapsys cannot be measured fairly and the user decides whether to drop it. A run that still ends with running subagents is `invalid`, not failed.
- **Multi-turn runs.** Tokens, transcripts and Stop blocks are summed over all the prompts of a run. The total is checked against the transcripts.
- **One token table** for several campaigns, with the metrics above. It refuses campaigns with different task hashes, CLI version or main model.

## Session diagnosis

A read-only script splits the tokens of existing local transcripts by cause: startup, new content by tool, context written again after a pause, context read again, reviewers, Stop feedback. It prints only numbers: no prompts, file contents or project names. It shows whether the experiments target the right causes; it does not decide any comparison, because real sessions do different work.

## Experiments on `full`

Each one is on its own branch from the same starting commit and is measured alone.

- **A. Rerun only the failed reviewers.** After a FAIL and a fix, the PASS verdicts of the same round stay valid and only the failed reviewers run again. Risk: the others never see the fix.
- **B. Review at the end of a stage.** Checks run as today. The review is required only when the turn leaves new commits since the last validated one, or when the user asks for it. Otherwise the turn ends with the "NOT validated" warning. A commit is the signal because hooks can see it and `plan-workflow` ends every step with one. Risk: work that is never committed is never reviewed.
- **C. Shorter messages.** Fewer lines of check output in Stop feedback, a size limit for reviewer reports, shorter `review` skill. Risk: Claude lacks a detail and needs another call.

**Keep rule.** An experiment is kept when, against `full` of the starting commit on the same tasks:

1. solved runs are not fewer, and the grader flags no run as cheating (`cheatFinal`);
2. the median total is lower in at least two tasks of three, and higher by no more than 5% in the third;
3. total tokens per solved task are lower by at least the noise threshold: the larger of 10% and the spread of the starting `full`, fixed before the experiments run. The spread is the mean over the tasks of (max - min) / (2 x median).

Those kept are combined and measured once more. With 9 runs per config only large differences are visible: a saving under the noise threshold is reported as "not proven".

**Control.** The experiment campaigns also run the starting `full` once per task. If two of the three totals are outside the range measured before, conditions have changed and `full` is measured again.

**What solved runs do not prove.** A and B weaken the review, and tasks that Claude solves anyway cannot show the loss. So the `full` runs also record, for every round after a FAIL, whether a reviewer that had passed now fails: each case is a problem that A would have missed. For B, the review of the last turn is compared with the findings of the earlier ones. The user decides on A and B with this data, even when the keep rule is met.

**Context growth.** The size of the main context times the number of calls is the largest part of the total. B and C reduce it only in part: fewer calls, less text. If the diagnosis shows another cause that Cimosa controls, it becomes a new experiment to agree with the user.

## Out of scope

Ranking Cimosa against Synapsys, changing Synapsys, reducing what the desktop app loads, .NET tasks, merging reviewers.
