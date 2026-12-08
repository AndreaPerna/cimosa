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

## Limits of the harness for this work

- `checkIsolation` in `eval/preflight.js` accepts only the `cimosa` plugin and rejects a forced main agent. Synapsys forces `cortex` through its plugin `settings.json`.
- `claude -p` does not wait for background subagents (check V11 in `eval/README.md`). Synapsys delegates all writing, so a background Neuron would be cut off.
- Allowed shell commands are `node` and a few `git` ones. One `full` run failed its review because appending a test through the shell was refused. Refusals must be counted, or they are mistaken for plugin behavior.
- Synapsys is at `C:\JobAP\Synapsys`, plugin folder `src/claude`, commit 7af29b7 and clean when checked. Cortex, Lobe and Dendrite are pinned to Opus, Neuron, Axon and Myelin to Sonnet, Fasciculus and Nexus to Haiku.
