# Needle: results

## Measured run (2026-12-10)

Campaign `2026-12-10T08-50__41eb35a`: `full`, `c2-bug-ledger`, Opus 5.5, Cimosa 0.4.0. Against `c2-bug-ledger__full__r1` of the pilot (`2026-12-09T08-43__a892dea`, Cimosa before the needle). One run each: no spread.

| | Pilot (no needle) | Needle |
|---|---|---|
| Solved, hidden tests | yes, 8/8 | yes, 8/8 |
| Total tokens | 1.53M | 2.09M |
| Opus | 1.39M | 1.62M |
| Sonnet | 0.15M (reviewers) | 0.48M (needle 0.31M, reviewers 0.17M) |
| Main calls | 30 | 31 |
| Largest main context | 65,345 | 77,900 |
| Shell output in the main session | 93,759 | 260,439 |
| Stop blocks | 0 | 4 |
| Review rounds | 2 | 2 |
| Time | 173 s | 324 s |

The thresholds of `design.md` are not met: Opus tokens are higher, not under 50%, and the total is 1.37 times the pilot's.

## What the transcript shows

- **Opus still did the research.** It read every source file with `cat` through the shell, ran the tests, and on the second prompt investigated the yearly totals with `node -e` experiments. The needle did only the edits. The research is most of the main session's tokens, so moving only the writing saves little.
- **Opus first tried to write the test itself**: a heredoc through the shell (refused by the eval permissions) and then Edit (denied by the hook). Only then did it launch the needle.
- **The same needle was continued three times** with `SendMessage`, to make a rounding test fail on the old code. Opus checked each version itself, copying the old code to a folder and running the tests there.
- **Four Stop blocks:** twice the final message lacked the test command and its output, once the verdicts were missing, once `reviewer-tests` failed.
- Opus made the commit itself, through the shell.
- The needle wrote without stalling on permission prompts, and the reviewers ran on the final diff. No file was written by Opus from the shell except the commit.

## Reading

Delegating only the writing does not reduce Opus tokens on this task: Opus keeps reading the code to write a precise brief and to check the result, and the needle rounds add calls. The saving seen in Synapsys comes from delegating the investigation too: its main session made 5 calls on this task, with a 22,000 token context. The next change to try is a brief at the level of the goal (symptom, constraints, tests to pass), with the needle reading the code, investigating and reporting, and Opus reading only the needle's report and the diff.
