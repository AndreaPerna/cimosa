# Needle: plan
Status: approved (2026-12-09)

Read `research.md` and `design.md` first. Steps marked RUNS need a yes from the user right before, with the number of runs.

## Acceptance criteria

- The main session cannot edit project code with file tools; it can edit the review-exempt files (documents and exempt config files) and files outside the project. The needle can edit code.
- The rules, the session start context and the skills say who writes, and `CORE_RULES` stays within its length limit.
- `node --test tests/hooks` and `node --test eval/tests` pass after every step.
- The measured run is solved and its tokens are recorded next to the pilot's, with the checks listed under "Measure" in `design.md`.

## Steps

- [x] 1. `pre-file.js`: deny the main session's edits of project files except the review-exempt ones and files outside the project root; subagents unchanged. Failing tests first in `tests/hooks/pre-file.test.js`, covering: Edit, Write, MultiEdit and NotebookEdit by the main session on code, a test file, `package.json` and `SKILL.md` (denied); a document, `.cimosa/config.json` (ask kept) and a file outside the root (allowed); `..` and a link that leads into the project (denied); `cimosa:needle` and another subagent type (allowed as today). Commit.
- [x] 2. `agents/needle.md` as in the design. Test in `tests/hooks/skills.test.js` (or the agents test, if there is one) that it exists with `model: sonnet`, its write tools and no Agent tool. Commit.
- [x] 3. Rules and skills: `cimosa-rules`, `CORE_RULES`, `test-first`, `plan-workflow`, `review`; `docs/reference.md` with the needle and the accepted risks; changelog entry. Update the tests that check these texts. Commit.
- [x] 4. Check the eval harness with the needle: the isolation check accepts `cimosa:needle`, the permission prompt server approves the needle's test edits in `full` as it does for the main session, dry run of `--configs full --tasks c2-bug-ledger`. Fix and test what breaks. Commit.
- [x] 5. Measured after the release, on the user's request (2026-12-10): solved, but Opus and total tokens higher than the pilot; see `results.md`. The user had chosen to merge and release first (2026-12-09). RUNS (1): `node eval/run.js --configs full --ref <commit of step 4> --model claude-opus-5-5 --tasks c2-bug-ledger --reps 1`. Read the transcript for every check under "Measure" in `design.md`. Record the result next to the pilot's in `results.md` of this folder. Commit.
- [x] 6. Show the result to the user. If the run is not solved or the main model's tokens are not lower, stop without merging. Otherwise, on a yes, merge the branch into `main`; the release is separate, with `/cimosa:release`.
