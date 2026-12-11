---
name: plan-workflow
description: Research, plan, implement workflow for non-trivial features, with a plan interview and a design doc reviewed by a fresh-context agent. Use before building a feature that is not a small fix.
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/preview.js" *)
---

# plan-workflow

Small fixes skip this. For anything larger, keep the work in one folder per feature, `docs/plans/<topic>/`, unless the project already has a place for plans. If the folder already exists for this feature, read it and resume from the first step not done, after checking `git log` and that the user approved the plan. If some steps are done, first run the preview of step 5 to show where the work stands.

1. **Research.** Read the relevant code and docs. Save findings to `research.md`.
2. **Interview.** Ask the user one question at a time about goals, constraints, edge cases and trade-offs, proposing a recommended answer each time. Use AskUserQuestion, not free-text questions.
3. **Design doc and plan.** Write `design.md`, and `plan.md` with the goal, decisions, risks, acceptance criteria and small steps, each ending in a commit. Decisions and risks go only in `plan.md`; `design.md` cites their codes. Write these items exactly so, with any headings:

   ```markdown
   - **D1 Title** (S1, S2): choice. Instead: alternative.
   - **R1 Title** (S2): risk and what limits it.
   - [ ] **S1 Title** (data|logic|ui|test|config|docs|security): one short sentence.
     Indented details, files and the check that closes the step.
   ```
4. **Fresh review.** Launch the `cimosa:design-reviewer` subagent with only the paths of the design doc and the plan. It is read-only and has no context from this conversation. Fix what it finds.
5. **Approval.** Run `node "${CLAUDE_SKILL_DIR}/preview.js" <path of plan.md>` with Bash: it opens a visual preview, unless the project turned it off. Never read or write the page. On an error fix the named line and retry once, then go on without it and tell the user why. Ask the user to approve the plan with AskUserQuestion, giving the page path if there is one and saying that corrections copied from it can be pasted as the answer. After corrections, update the files, run the preview and ask again. Do not implement before the answer. Once approved, write `Status: approved` at the top of `plan.md`.
6. **Implement** every step in order, with `cimosa:test-first`: the `cimosa:needle` subagent writes the code from your brief by goal; launch a new needle for each brief, with the previous report. Tick the step in `plan.md` once its tests pass, before you commit, so that the tick is in the same commit as its code. You commit after each step, once reviewed, with the user's git identity and no AI attribution.

The approval in step 5 covers the whole plan, including the tests it describes: do not ask again between steps, do not end the turn after a step or a needle report, and go straight on to the next step until every step is done. Stop only for a blocker, a failing check you cannot fix, a decision that truly belongs to the user, or a review verdict that needs a design change, and say why. The same holds for `cimosa:test-first` inside the plan: its approval step is already given for the plan's tests, so skip it.

Mid-work approvals always go through AskUserQuestion: it keeps the turn open. A plain question in text ends the turn and triggers the end-of-work checks.
