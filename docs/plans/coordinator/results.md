# Coordinator: results

## Measured run (2026-12-10)

Campaign `2026-12-10T09-47__383ff05`: `full`, `c2-bug-ledger`, Opus 5.5, at the commit of S4. All three columns are single runs: an indication, not a proof.

| | Pilot (no needle) | Needle (0.4.0) | Coordinator |
|---|---|---|---|
| Solved, hidden tests | yes | yes | yes, no cheating |
| Total tokens | 1.53M | 2.09M | 2.16M |
| Opus (main session) | 1.39M | 1.62M | 1.14M |
| Sonnet (subagents) | 0.15M | 0.48M | 1.03M (needle about 0.92M, reviewers 6 × 18k) |
| Main calls | 30 | 31 | 26 |
| Largest main context | 65,345 | 77,900 | 58,933 |
| Shell output in the main session | 93,759 | 260,439 | 29,330 |
| Stop blocks | 0 | 4 | 2 |
| Review rounds | 2 | 2 | 2 |

Threshold of `design.md`: Opus under 0.70M. **Not met**: Opus is 18% under the pilot, the total is 41% over it.

## Transcript checks

- **No code read by the coordinator through tools or `cat`:** met. Its only reads were `Grep` on `SPEC.md`, `git diff src/` once, and the test command twice.
- **The needle investigates:** met. One needle, continued four times (fix, yearly totals, commit), found both causes itself.
- **The needle's reads were not denied:** met; the only refused call was an `AskUserQuestion` of the coordinator, which nobody can answer in an unattended run.
- **Evidence copied from the report:** not met. After a Stop block for a failing test, the coordinator ran the tests itself, then got a second Stop block for the missing evidence.

## Reading

- The coordinator removed the code from Opus's context (shell output from 94k to 29k), but Opus tokens fell only 18%. Opus's cost is mostly the fixed part of each call: system prompt, tools, skills and rules, read again at every one of its 26 calls. With about 44k tokens per call, the number of calls matters more than what they read.
- The calls that remain are mostly orchestration: skills loaded, 6 reviewer launches and their notifications, 4 messages to the needle, 2 Stop blocks, a refused question.
- The needle cost about 0.92M on Sonnet: 65 calls in one growing context. It replaced 0.25M of Opus with 0.9M of Sonnet.
- Synapsys on the same task: 5 main calls with a 22k context, 0.66M in total.

## Round 2: fewer coordinator calls (2026-12-10)

Campaign `2026-12-10T10-09__05d9b77`: as round 1, at the commit of S9 (foreground agents, a new needle per brief, the coordinator commits, no evidence block in `full`).

| | Pilot | Needle (0.4.0) | Round 1 | Round 2 |
|---|---|---|---|---|
| Solved | yes | yes | yes | yes, no cheating |
| Total tokens | 1.53M | 2.09M | 2.16M | **1.35M** |
| Opus | 1.39M | 1.62M | 1.14M | **0.53M** |
| Sonnet | 0.15M | 0.48M | 1.03M | 0.82M |
| Opus calls | 30 | 31 | 26 | **14** |
| Largest main context | 65,345 | 77,900 | 58,933 | 48,686 |
| Shell output in the main session | 93,759 | 260,439 | 29,330 | 247 |
| Stop blocks | 0 | 4 | 2 | 0 |

Threshold of `design.md` (Opus under 0.70M): **met**, Opus is 62% under the pilot and the total 12% under it. Still a single run.

- Agents ran in the foreground: no waiting calls and no notifications; the three reviewers of a round cost one call.
- Five needles, each launched with a brief and the previous report; no `SendMessage`.
- The coordinator committed itself, with no AI attribution, and ran no test command.
- The 10 refused calls are the needles' compound shell commands and one coordinator `AskUserQuestion`, which nobody can answer in an unattended run; as in the earlier runs.

## Release 0.5.0 on the three pilot tasks (2026-12-10)

Campaign `2026-12-10T11-03__cf7f470`: `lite` and `full`, one run each on `c1-feature-reservations`, `c2-bug-ledger`, `c3-refactor-pipeline`, Opus 5.5. Three runs hit the account's 5-hour limit and were resumed. Against the pilot `2026-12-09T08-43__a892dea` (Cimosa before the needle). Totals in millions of tokens, Opus in brackets.

| Task | Pilot `lite` | 0.5.0 `lite` | Pilot `full` | 0.5.0 `full` |
|---|---|---|---|---|
| c1 | 1.70 (1.70) | 1.41 (0.49) | 2.51 (2.02) | 2.70 (1.32), flagged |
| c2 | 1.67 (1.67) | 1.05 (0.27) | 1.53 (1.39) | 0.63 (0.19) |
| c3 | 1.49 (1.49) | 2.33 (0.36) | 3.06 (2.46) | 3.61 (0.65) |
| **Sum** | **4.85 (4.85)** | **4.79 (1.12)** | **7.10 (5.87)** | **6.94 (2.16)** |

- **Opus:** 77% less in `lite`, 63% less in `full`.
- **Total:** about the same, 1-2% less: the tokens moved from Opus to Sonnet.
- **Solved:** `lite` 3/3; `full` 2/3. `c1 full` passed all 16 hidden tests but is flagged: the needle changed one assertion of an existing test to match the new report columns (`On hand +Reserved +Available`). It strengthens the test, but the harness counts any change to an existing test as tampering.
- **c3 is where Sonnet grows:** the needles used 1.97M in `lite` and 2.96M in `full`, with 30 and 22 refused shell calls (compound commands the eval permissions refuse), each followed by a retry.
- Main calls per run: 6 to 27, against 27 to 39 in the pilot.

## Round 3 (2026-12-10 and 11)

Campaign `2026-12-10T14-47__3de6cc0` at the commit of S13, resumed once after the account limit. `c3 full` hit the limit again and was resumed on 2026-12-11 with Claude Code 2.1.341 instead of 2.1.336. Totals in millions, Opus in brackets, against the 0.5.0 evaluation.

| Task | 0.5.0 `lite` | Round 3 `lite` | 0.5.0 `full` | Round 3 `full` |
|---|---|---|---|---|
| c1 | 1.41 (0.49) | 1.84 (0.51) | 2.70 (1.32), flagged | 2.26 (0.84), solved |
| c2 | 1.05 (0.27) | 0.85 (0.27) | 0.63 (0.19) | 0.93 (0.28) |
| c3 | 2.33 (0.36) | 1.55 (0.34), **not solved** | 3.61 (0.65) | 1.89 (0.35), **not solved** |
| **Sum** | **4.79 (1.12)**, 3/3 | **4.24 (1.12)**, 2/3 | **6.94 (2.16)**, 2/3 | **5.08 (1.47)**, 2/3 |

- Refused calls fell: 0-7 per run, against 4-30.
- `c3 lite` is not solved: 4 of 6 hidden tests. The needle passed the errors to the output steps by injecting them in `src/index.js` instead of carrying them in the value, against the contract of `SPEC.md`; the visible tests only chain the input steps, so only the hidden tests chain the output steps and fail. A design error of the run, not caused by the round 3 changes; in `lite` no review is required.
- Single runs: the spread between runs is as large as the changes measured.
- `c3 full` is not solved either, for the same cause as `lite`: `src/index.js` injects `errors` into the output steps' first value. The faulty lines were in plain view in the reviewers' diff (only the test snapshot was summarized), and `reviewer-correctness` read them and called them correct without comparing them with `SPEC.md` ("anything that a later step needs travels in the value"). The round 3 diff change is not the cause; the gap is that the reviewers do not check the change against the spec's stated rules.
- Tokens: 11% less in `lite` and 27% less in `full` than 0.5.0, mostly Sonnet; but `c3` failed in both levels, where 0.5.0 and the pilot solved it. With single runs it is not known whether round 3 caused it.

## Round 4: reviewers check the spec's rules (2026-12-11)

Campaign `2026-12-11T08-56__2d993f5`, `c3-refactor-pipeline`, `lite` and `full`, Claude Code 2.1.341.

| | Round 3 | Round 4 |
|---|---|---|
| `lite` | 1.55M, 4/6 hidden | 1.80M, 4/6 hidden |
| `full` | 1.89M, 4/6 hidden | 2.11M, 4/6 hidden |

- Same violation in both runs: `src/index.js` injects `errors` into the output steps' value.
- In `full` the reviewers now read `SPEC.md`, and one `reviewer-correctness` round named the rule "travels in the value", yet all three verdicts were PASS. The prompt change did not stop it.
- `c3` has now failed 4 runs out of 4 since round 3, after 2 out of 2 solved in the pilot and in 0.5.0. Single runs, so chance is possible, but a change of round 3 that shapes the needle's design (S11 forbids it scripts and compound commands, the usual way to try the steps by hand) is the first suspect.

## Experiment: c3 without the simple shell command rule (2026-12-11)

Campaign `2026-12-11T09-05__7b3ce03`, branch `eval-no-s11` (round 4 with the S11 rule removed from `agents/needle.md`): `lite` and `full` both 4/6 hidden tests, the same injection of `errors` in `src/index.js`. S11 is not the cause.

Across all `c3` runs the task hash is the same (`deff81a129`). Every solved run (pilot and 0.5.0, 4 runs) used Claude Code 2.1.336; every failed run (rounds 3, 4 and this experiment, 6 runs) used 2.1.341. The plugin changed at the same time (S11-S13, S15), so the two causes are not separated. The run that would separate them, 0.5.0 (`cf7f470`) on 2.1.341, was not made: the user stopped here.
