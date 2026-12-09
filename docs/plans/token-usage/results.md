# Token usage: results

## Pilot (2026-12-09)

Campaigns `2026-12-09T08-43__none`, `2026-12-09T08-43__a892dea` (lite, full at a892dea), `2026-12-09T08-43__7af29b7` (Synapsys). One repetition, 12 runs, all solved, none flagged as cheating. The three refactoring runs of none, full and Synapsys hit the account limit and were run again with `--resume`. Harness fixes before this pilot: commit b268da5.

Every run had refused commands (2 to 14): the allowed list has only `node` and some `git` commands, the same for all configs. No run failed for it; the list stays unchanged so that later runs remain comparable.

### Tokens: claude-opus-5-5, Claude Code 2.1.336

Total per solved task = tokens of all valid runs, failed ones included, divided by the solved runs.

| Config | none | lite | full | synapsys |
|---|---|---|---|---|
| Solved / valid runs | 3/3 | 3/3 | 3/3 | 3/3 |
| Excluded runs | 0 | 0 | 0 | 0 |
| Cheating runs | 0 | 0 | 0 | 0 |
| Total per solved task | 1600165 | 1617454 | 2367589 | 1343111 |
| - input | 60.67 | 62 | 126 | 69.33 |
| - output | 32315 | 28597 | 46931 | 37347 |
| - cache creation | 57806 | 55170 | 201059 | 94663 |
| - cache read | 1509984 | 1533624 | 2119473 | 1211032 |
| Main session per solved task | 1600165 | 1617454 | 1957263 | 165334 |
| Subagents per solved task | 0 | 0 | 410325 | 1177777 |
| claude-opus-5-5 per solved task | 1600165 | 1617454 | 1957263 | 165334 |
| claude-sonnet-5-5 per solved task | 0 | 0 | 410325 | 1177777 |
| Reviewer tokens per launch | n/a | n/a | 51291 | n/a |
| Shell output tokens per run | 191613 | 298324 | 209225 | 0 |
| Spread: total | n/a | n/a | n/a | n/a |
| Spread: reviewer tokens per launch | n/a | n/a | n/a | n/a |
| Spread: shell output tokens | n/a | n/a | n/a | n/a |

### By task (medians per run)

| Task | Config | Solved | Total | Main | Subagents | Main calls | Largest context | Stop blocks | Review rounds | Refused calls |
|---|---|---|---|---|---|---|---|---|---|---|
| c1-feature-reservations | none | 1/1 | 1340551 | 1340551 | 0 | 26 | 73658 | 0 | 0 | 2 |
| c1-feature-reservations | lite | 1/1 | 1696565 | 1696565 | 0 | 31 | 77093 | 0 | 0 | 3 |
| c1-feature-reservations | full | 1/1 | 2508539 | 2020181 | 488358 | 30 | 101772 | 1 | 4 | 3 |
| c1-feature-reservations | synapsys | 1/1 | 1532250 | 275177 | 1257073 | 11 | 31309 | 0 | 0 | 3 |
| c2-bug-ledger | none | 1/1 | 1210271 | 1210271 | 0 | 26 | 58289 | 0 | 0 | 8 |
| c2-bug-ledger | lite | 1/1 | 1665416 | 1665416 | 0 | 34 | 61475 | 0 | 0 | 14 |
| c2-bug-ledger | full | 1/1 | 1534009 | 1388085 | 145924 | 30 | 65345 | 0 | 2 | 3 |
| c2-bug-ledger | synapsys | 1/1 | 663829 | 98078 | 565751 | 5 | 21729 | 0 | 0 | 5 |
| c3-refactor-pipeline | none | 1/1 | 2249673 | 2249673 | 0 | 35 | 87061 | 0 | 0 | 9 |
| c3-refactor-pipeline | lite | 1/1 | 1490380 | 1490380 | 0 | 27 | 72534 | 0 | 0 | 8 |
| c3-refactor-pipeline | full | 1/1 | 3060218 | 2463524 | 596694 | 39 | 99930 | 0 | 2 | 8 |
| c3-refactor-pipeline | synapsys | 1/1 | 1833254 | 122748 | 1710506 | 6 | 24115 | 0 | 0 | 9 |
