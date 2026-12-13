# Design: test suite as a pyramid

Decisions and risks are in [plan.md](plan.md); this file says how the pieces fit. The per-file time baseline is in [research.md](research.md).

## Layers (D10)

| Folder | What | Share | Cost |
|---|---|---|---|
| `unit/` | `lib/*` functions and hook `run(input, context)` called in process, data in memory; no `child_process`, no git | at least 80% | ~1 ms each |
| `integration/` | `lib/state.js` against real git (D3); one real kill per kill path with a stub child (D6) | small | 50-300 ms |
| `smoke/` | one real `node hooks/scripts/X.js` spawn per script with a wrapper (S2) | one per script | 100-200 ms |

The same folders exist under `tests/hooks` and `eval/tests`. `node --test <folder>` gives the count per layer.

## Hook scripts (D2, R2, R6, R7)

A script with logic in its body becomes:

```js
function run(input, context) { /* today's body, returns { stdout, exitCode } */ }
module.exports = { run };
if (require.main === module) { /* read stdin, call run with process cwd/env, write, exit; crash handling as today */ }
```

`context` carries `cwd` and `env`, so tests never change the global process. Only the wrapper touches stdin, stdout and `process.exit`; the smoke tests written in S2, before the refactor, pin its behavior on success, on a crash and on invalid stdin.

## Rules (D4, D9)

Tests are tables: `[input, config, expected decision]`, one `test()` per row through a loop, so a failure names the row. The rows are today's cases. The config is a plain object; how the config file is read and its fallbacks are tested once in `config.test.js`.

## Gate (D3, R1)

The gate decision (verdicts, failed rounds, exemptions, missing reviewers) is tested from an in-memory snapshot and verdict list in `unit/gate-decision.test.js`. Verdict line parsing is in `unit/verdict-parsing.test.js`, the checks stop runs in `unit/stop-checks.test.js`. Whether a git change shows in the diff snapshot is tested once in the state integration tests.

## Kill paths (D6, R5)

The test calls the existing runner in process with a short timeout argument and a stub child that never ends. No environment variable or config key is added, so nothing outside the tests can shorten a timeout.

## Shared helpers

One `tests/hooks/helpers.js` with the temp directory and git repo helpers, used only by `integration/` and `smoke/`.

Order-dependent files: `integration/stop-git.test.js` and `integration/stop-review.test.js` (its GT-15 to GT-14 sequence) advance one shared repository through their tests, which run in the order written (node:test runs the tests of one file in order). Each says so in its header, and a later test asserts that the earlier one finished. The other files that share a repository (turn-start*) reset it per test with `makeScoper`.

## Coverage (D7)

`coverage.md` is written in S1. Each step fills the owning test of its rows; an old test is deleted only when every row it covered has an owner.
