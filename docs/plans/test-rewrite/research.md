# Research: rewrite the test suite

Goal from the user: too many tests are too long and heavy; rewrite them following the cimosa rules (pyramid, mostly unit).

## Current state

- Plain Node, no package.json, no dependencies. Tests use only `node:test` and `node:assert/strict`.
- Test command (`.cimosa/config.json`, CI, README): `node --test tests/hooks`. CI (`.github/workflows/test.yml`) runs only that, on Windows, Ubuntu and macOS.
- `eval/tests` and `skills/security-audit/*.test.cjs` run only in the release checks, not in CI.

| Suite | Tests | Wall time (Windows, sequential) |
|---|---|---|
| tests/hooks | 375 (1 skipped) | 4m29s |
| eval/tests + security-audit | 182 (12 skipped) | 35s |

## Where the time goes in tests/hooks

About 15-20 tests take most of the 269 s. The rest cost 0.2-0.6 s each, which is one `node` spawn.

| File | Tests | Lines | Time (parallel, relative) |
|---|---|---|---|
| review-gate.test.js | 37 | 645 | 265 s |
| stop.test.js | 38 | 557 | 214 s |
| pre-file.test.js | 22 | 363 | 114 s |
| pre-bash.test.js | 19 | 283 | 93 s |
| turn-start.test.js | 14 | 236 | 91 s |
| session-start.test.js | 20 | 229 | 30 s |
| post-edit.test.js | 6 | 104 | 21 s |
| state.test.js | 23 | 259 | 18 s |
| all others | | | under 5 s each |

Slowest single tests: review-gate:545 (49 s, 10 git repos in one test), review-gate:471 (37 s), stop:453 (33 s), pre-file:308 (29 s), turn-start:83 (19 s), post-edit:84 (18 s).

## Causes

1. Every hook script is tested by spawning `node hooks/scripts/X.js` with JSON on stdin. The scripts export nothing callable in process.
2. Loops of spawns inside one test: pre-file:55 (7 tools x every sensitive file, repeated for 4 config states), post-edit:84 (templates x odd names), review-gate:545 (5 change types x committed, a new git repo each).
3. Real `git init` + commits rebuilt per test (review-gate, stop, turn-start, state), with the helpers copied into each file.
4. The same gate and verdict scenarios are run through stop.js in both review-gate.test.js and stop.test.js, and lib/state.js behavior again in state and turn-start.
5. pre-file and pre-bash repeat the full rule matrix for each config state (absent, invalid, lite, full).
6. Real hang/kill scenarios in stop.test.js and eval run-one/campaign (4-5 s each).

## Gaps in direct unit tests

- lib/bash-tokenizer.js: no direct test.
- lib/command-rules.js (464 lines): mostly tested through spawned pre-bash.js.
- lib/verdicts.js, lib/review-agents.js: no direct test.
- All hook entry points: spawn only.

## Conventions that apply

- docs/reference.md: `testShape` pyramid means about 80% unit tests; a unit is a unit of behavior through the public API; no mocks between internal parts.
- The cimosa config of this repo sets no `testShape`, so the default pyramid applies.
