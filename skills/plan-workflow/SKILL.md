---
name: plan-workflow
description: Research, plan, implement workflow for non-trivial features, with a plan interview and a design doc reviewed by a fresh-context agent. Use before building a feature that is not a small fix.
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/preview.js" *)
---

# plan-workflow

Small fixes skip this. For anything larger, keep the work in one folder per feature, `docs/plans/<topic>/`, unless the project already has a place for plans. If the folder already exists for this feature, read it. `Status: approved` at the top of `plan.md` is the proof of the approval. With it, go to step 6, with no new interview, review or approval; a step is done only when ticked and committed (check `git log` and `git status`): review and commit a ticked step with uncommitted code first, and continue, do not redo, the code of an unticked one. Without it, if `design.md` and `plan.md` exist, run step 4 again, then ask for the approval; otherwise resume from the first of steps 1 to 3 not done. If some steps are done, first run the preview of step 5 to show where the work stands.

1. **Research.** Read the relevant code and docs. Save findings to `research.md`.
2. **Interview.** Ask the user one question at a time about goals, constraints, edge cases and trade-offs, proposing a recommended answer each time. Use AskUserQuestion, not free-text questions.
3. **Design doc and plan.** Write `design.md`, and `plan.md` with the goal, decisions, risks, acceptance criteria and small steps, each ending in a commit. Decisions and risks go only in `plan.md`; `design.md` cites their codes. Write these items exactly so, with any headings:

   ```markdown
   - **D1 Title** (S1, S2): choice. Instead: alternative.
   - **R1 Title** (S2): risk and what limits it.
   - [ ] **S1 Title** (data|logic|ui|test|config|docs|security): one short sentence.
     Indented details, files and the check that closes the step.
   ```

   When the change touches 3 or more connected components, `design.md` also gets a `## Map` section: the whole flow, unchanged parts too, at most 15 components (group small parts) and 30 links. No map for a smaller change. The preview reads the map only from the `design.md` in the same folder as `plan.md`. Titles are short (30 characters), as people say them, not only file names. Exactly so:

   ```markdown
   ## Map

   - **C1 Sign-in page** (changed; S1): one sentence.
     Indented details.
   - **C2 Session store** (same): one sentence.
   - **C3 Google sign-in** (new; S1, S2): one sentence.
   - **C4 Password check** (removed; S2): one sentence.
   - C1 -> C3: label, optional
   - C1 -> C2
   - C4 -> C2: up to 40 characters
   ```

   `new`, `changed` and `removed` components name their steps; `same` ones name none. A link is new or removed when one of its ends is; between two other components, mark it `C1 -> C2 (new)` or `(removed)`.
4. **Fresh review.** Launch the `cimosa:design-reviewer` subagent with only the paths of the design doc and the plan. It is read-only and has no context from this conversation. Fix what it finds.
5. **Approval.** Run `node "${CLAUDE_SKILL_DIR}/preview.js" <path of plan.md>` with Bash: it opens a visual preview, unless the project turned it off. Never read or write the page. The map is on its first tab. On an error fix the named line and retry once, then: for an error starting with `design.md`, run it with `--skip-broken-map` and say in the approval question why the map is missing; for any other, go on without the preview and tell the user why. Ask the user to approve the plan with AskUserQuestion, giving the page path if there is one and saying that corrections copied from it can be pasted as the answer. Offer two ways to say yes, "approve and continue here" (first) and "approve and start clean". After corrections, update the files (those with a C code go into `design.md`, map and text), run the preview and ask again. Do not implement before the answer. Once approved either way, write `Status: approved` at the top of `plan.md`. On "start clean", then end the turn and start no step: give the user the two commands to type, `/clear` and then `/cimosa:plan-workflow <topic>` (the folder name; outside `docs/plans`, the folder path); do not run `/clear` yourself. If the design or the plan later changes in substance (not ticks or small wording fixes), remove `Status: approved` until the user approves again.
6. **Implement** every step in order, with `cimosa:test-first`: the `cimosa:needle` subagent writes the code from your brief by goal; launch a new needle for each brief, with the previous report. Tick the step in `plan.md` once its tests pass, before you commit, so that the tick is in the same commit as its code. You commit after each step, once reviewed, with the user's git identity and no AI attribution.

The approval in step 5 covers the whole plan, including the tests it describes: do not ask again between steps, do not end the turn after a step or a needle report (the clean start of step 5 is the one exception), and go straight on to the next step until every step is done. Stop only for a blocker, a failing check you cannot fix, a decision that truly belongs to the user, or a review verdict that needs a design change, and say why. The same holds for `cimosa:test-first` inside the plan: its approval step is already given for the plan's tests, so skip it.

Mid-work approvals always go through AskUserQuestion: it keeps the turn open. A plain question in text ends the turn and triggers the end-of-work checks.
