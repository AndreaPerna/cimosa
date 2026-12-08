---
name: plan-workflow
description: Research, plan, implement workflow for non-trivial features, with a plan interview and a design doc reviewed by a fresh-context agent. Use before building a feature that is not a small fix.
---

# plan-workflow

Small fixes skip this. For anything larger, keep the work in one folder per feature, `docs/plans/<topic>/`, unless the project already has a place for plans. If the folder already exists for this feature, read it and resume from the first step not done, after checking `git log` and that the user approved the plan.

1. **Research.** Read the relevant code and docs. Save findings to `research.md`.
2. **Interview.** Ask the user one question at a time about goals, constraints, edge cases and trade-offs, proposing a recommended answer each time. Use AskUserQuestion, not free-text questions.
3. **Design doc and plan.** Write `design.md`, and `plan.md` with acceptance criteria and small steps as checkboxes (`- [ ]`), each step ending in a commit.
4. **Fresh review.** Launch the `cimosa:design-reviewer` subagent with only the paths of the design doc and the plan. It is read-only and has no context from this conversation. Fix what it finds.
5. **Approval.** Ask the user to approve the plan with AskUserQuestion. Do not implement before the answer. Once approved, write `Status: approved` at the top of `plan.md`.
6. **Implement** step by step, with `cimosa:test-first`. Tick the step in `plan.md` once its tests pass, in the same commit as its code. Commit after each step with the user's git identity and no AI attribution.

Mid-work approvals always go through AskUserQuestion: it keeps the turn open. A plain question in text ends the turn and triggers the end-of-work checks.
