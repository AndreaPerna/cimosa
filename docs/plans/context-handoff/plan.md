# Context handoff

Status: approved

## Goal

Long work with cimosa keeps its thread when the session is compacted, and can start its implementation from a clean context.

## Decisions

- **D1 Same in lite and full** (S1): the coordinator and the needle work at both levels, so the hook does too. Instead: only in `full`.
- **D2 No new files or state** (S1, S2): the summary and `plan.md` carry the work. Instead: save each needle report to a file; to reconsider if the summary proves not enough.
- **D3 Clean start as a choice** (S2): always offered in the approval question, never the default. Instead: only for large plans, or as the recommended option.
- **D4 No context meter** (S1): ordinary hooks do not get the tokens used, and Claude Code already compacts on its own. Instead: a mod that shows or triggers it.

## Risks

- **R1 The summary may still lose facts** (S1): the model writes it and the text is only an instruction. The live check limits this; D2 names the next step.
- **R2 Invented facts** (S1): asking for a report or an approval could make the summary make one up. The text forbids it and a live check looks for it.
- **R3 Automatic compaction untested** (S1): the docs give it the same behavior, but the live check uses a manual one, because an automatic one needs hundreds of thousands of tokens.
- **R4 Context lost with a clean start** (S2): what was said but not written in the files is gone. The approved files must be complete, which the fresh review already checks, and the user chooses.

- **R5 Skill text is only guidance** (S2): the model may not follow the resume rule every time. The live checks run each case once, so they show that it works, not how often.

## Acceptance criteria

- After a manual compaction, the summary holds the needle report, the open finding, the approval and the current step; with none of them in the session, it invents none.
- Text written by the user after `/compact` still counts.
- The approval question offers both ways, and a new session resumes an approved plan without asking again and without skipping uncommitted work.
- A plan changed in substance after the approval needs a new one.
- `node --test tests/hooks` is green.

## Steps

- [ ] **S1 Compaction instructions** (logic): add the PreCompact hook that tells the summary what to keep.
  Files: `hooks/scripts/pre-compact.js`, `hooks/hooks.json`, `tests/hooks/unit/hooks-json.test.js`, a smoke test for the script. Tests first. Closes with `node --test tests/hooks` green and the live compaction checks of the design.
- [ ] **S2 Clean start after approval** (logic): add the choice, the resume rule and the expiry of the approval to plan-workflow.
  File: `skills/plan-workflow/SKILL.md`. Closes with `node --test tests/hooks` green and the four live checks of the design.
- [ ] **S3 Reference** (docs): describe both changes and their limits.
  File: `docs/reference.md`, with R1, R3 and R5 among the accepted risks. The changelog is left to `/cimosa:release`.
