# Token usage: research

Findings of 2026-12-08. All amounts are tokens; money is out of scope by decision of the user.

## What the eval harness measures today

- Configs: `none`, `lite`, `full` (`eval/lib/campaign.js`). `none` is always a separate campaign.
- `totalTokens` = main session + subagents, each split into input, output, cache creation and cache read (`summarizeCost` in `eval/lib/metrics.js`).
- The main total matches the sum of the transcript messages, deduplicated by message id, in all 49 recorded runs (difference under 1%). All of them have a single `result` event: the case of several `result` events is not covered.
- Each run is one prompt sent to `claude -p`. There are no multi-turn runs.
- A campaign started with `--reps 3 --max-runs N` can be continued with `--resume`. The matrix is interleaved by repetition, so the first runs are a balanced pilot. Changing `reps` on resume is refused.

## Recorded results

Campaign `2026-12-06T19-02__6d68581`: 10 small tasks, 1 repetition, Opus 5.5 with Sonnet 5.5 reviewers, plugin older than 0.2.0.

| Mean per run | `lite` | `full` |
|---|---|---|
| Total | 140,164 | 363,046 |
| Subagents | 0 | 43,317 |
| Solved | 10/10 | 9/10 |

- The tasks are too easy to separate the configs on quality.
- Three `full` runs repeated the same Stop block 9 times. The calls after the second block used about 757,000 tokens, 21% of all `full` tokens. Commit 8f7c71a releases a repeated command or review failure: the two trap tasks measured again went from about 364,000 to 113,000 tokens on average.
- There is no usable `none` baseline (one run, on Haiku) and no Synapsys run.

## Real sessions

- `full` sessions (3): the main context grew to 214,000-301,000 tokens. Every call reads the whole context again, so the number of calls times the context size dominates the total.
- The repeated "No verdict" block cost about 1 million tokens in 7 calls in one session. Commit f45438e releases it on the second identical block.
- A reviewer uses a median of 163,000 (anti-cheat) to 273,000 (correctness) tokens per launch on real diffs. Every edit of a reviewable file asks for all three again.
- A desktop session starts at about 80,000 tokens, of which under 1,000 are Cimosa. The isolated harness starts at about 25,000.
- Synapsys desktop sessions started at about 37,500 tokens, and each Neuron subagent at about 42,000 (median).

## Where the tokens of real sessions go

`node eval/session-usage.js`, 2026-12-08: 4 `full` sessions (20 prompts, 255 main calls, 54.3 million tokens) and 7 `lite` sessions (54 prompts, 348 main calls, 82.2 million). Three more `lite` sessions had Synapsys as main agent and are left out. One `full` session later switched to `lite`. Forked calls count once. Shares are of the total, subagents included.

| Content of the main session, charged in every call that carries it | `full` | `lite` |
|---|---|---|
| Startup (system prompt, tools, skills of the desktop app) | 37.2% | 33.6% |
| Output of Claude, kept in the context | 17.3% | 13.1% |
| Shell output | 16.9% | 30.8% |
| MCP tools | 5.7% | 0.8% |
| Stop feedback, reviewer reports and Cimosa skills | 1.7% | 0.0% |
| Reviewer subagents, outside the main session | 11.3% | 0.0% |

What the planned experiments can save at most in the `full` sessions:

| Experiment | Tokens it acts on | Share |
|---|---|---|
| A, rerun only the failed reviewers | 410,000 (1 failed round of 8; no reviewer that had passed then failed) | 0.8% |
| B, review at the end of a stage | No review: all 8 rounds were in turns with a commit. One "No verdict" block that f45438e does not already cover, about 430,000 | 0.8% |
| C, shorter messages | 946,000, if those texts disappeared completely | 1.7% |

Together they are about 3%, under the 10% limit of step 1.2. Two larger causes are not covered:

- **How reviewers read the diff.** 24 launches used 6.1 million tokens, 65-72% of them file reads, almost only the diff file. Diffs over 9,000 characters are read in chunks, often one per call, and every call reads the earlier chunks again: the median is 5-6 calls for each reviewer. The diff also contains documents, which the gate itself does not ask to review.
- **Long shell output.** In `full`, 19 results of 168 are over 8,000 characters and make 68% of the weight of shell output; in `lite`, 98 of 312 make 81%. Cutting each one at 8,000 characters would remove 37% and 41% of that weight, about 6% of all `full` tokens and 13% of `lite`. This is an upper limit: Claude may need another call for the missing part.

The script also splits main calls by phase. Those numbers are upper limits, because a phase lasts until the next prompt and includes the normal work done after a Stop block or a review.

## Limits of the harness for this work

- `checkIsolation` in `eval/preflight.js` accepts only the `cimosa` plugin and rejects a forced main agent. Synapsys forces `cortex` through its plugin `settings.json`.
- `claude -p` waits for background subagents only up to a limit; `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0` removes it (check V11 in `eval/README.md`). `summarizeCost` read the `usage` of the last `result` event only, which counts too few main tokens when there are several (V16); fixed in step 2.2.
- Allowed shell commands are `node` and a few `git` ones. One `full` run failed its review because appending a test through the shell was refused. Refusals must be counted, or they are mistaken for plugin behavior.
- Synapsys is at `C:\JobAP\Synapsys`, plugin folder `src/claude`, commit 7af29b7 and clean when checked. Cortex, Lobe and Dendrite are pinned to Opus, Neuron, Axon and Myelin to Sonnet, Fasciculus and Nexus to Haiku.
