# Context handoff: design

Two independent, small changes. Neither stores new state (D2).

## 1. Instructions for the compaction summary

A new script, `hooks/scripts/pre-compact.js`, registered in `hooks/hooks.json` for `PreCompact` with no matcher, so it covers manual and automatic compactions, `timeout` 10 and no `onFailure`. It ignores its input, prints a fixed plain text and exits 0. It never blocks a compaction. It works the same in `lite` and `full`, and outside git (D1).

The text:

> If this session is working on code with cimosa, keep these in the summary, when present: the last cimosa:needle report in full, because the next brief needs it; every reviewer finding still open, with file and line; what the user approved or decided, including the approval of a reproducing test; the path of plan.md and the step in progress. Leave out what is not present: never invent it, and never report as approved something the user did not approve.

It adds to what the user writes after `/compact` and does not replace it.

## 2. A clean start after the approval

In `skills/plan-workflow/SKILL.md`:

- **Step 5.** The approval question has two ways to say yes: "approve and continue here", listed first, and "approve and start clean" (D3). With both, `Status: approved` is written first. With the second, Claude ends the turn, giving the two commands to type: `/clear`, then `/cimosa:plan-workflow <topic>`. It starts no step.
- **Resume rule.** In the introduction: `Status: approved` at the top of `plan.md` is the proof of the approval.
  - With it, go to step 6 without a new interview, review or approval. A step is done only when it is ticked and committed: check `git log` and `git status`. A ticked step with uncommitted code goes through review and commit first; code of a step not ticked is continued, not redone.
  - Without it, when `design.md` and `plan.md` exist, run the fresh review again (step 4), then ask for the approval. Otherwise resume from the first of steps 1 to 3 not done.
- **Approval that expires.** When the design or the plan changes in substance after the approval, remove `Status: approved` and write it again only after a new approval. Ticks and small wording fixes do not count.
- **Do not end the turn.** The paragraph after step 6 names the clean start as the one exception.

## Map

- **C1 Work in progress** (same): the session where Claude coordinates and the needle writes the code.
  Needle reports, open findings and the approval of a test live only here.
- **C2 Compaction** (same): Claude Code shortens a session that has grown too long, on its own or with /compact.
- **C3 What to keep** (new; S1): a fixed text that tells the summary which facts must not be lost.
  Hook PreCompact, script hooks/scripts/pre-compact.js. It never blocks the compaction.
- **C4 Session summary** (same): what is left of the session after the compaction.
- **C5 Plan approval** (changed; S2): the question now has two ways to say yes, continue here or start clean.
- **C6 Plan files** (same): research, design and plan on disk, with the approval and the steps ticked.
- **C7 Clean start** (new; S2): Claude stops and gives the two commands to type.
  /clear, then /cimosa:plan-workflow with the topic.
- **C8 Resume rule** (changed; S2): decides from the files and from git where the work starts again.
- C1 -> C2: grows too long
- C2 -> C3: asks what to keep
- C3 -> C4: instructions
- C2 -> C4: writes
- C4 -> C1: work goes on
- C5 -> C6: writes the approval
- C5 -> C1: continue here
- C5 -> C7: start clean
- C7 -> C8: new session
- C6 -> C8: approval and ticks
- C8 -> C1: first step not done
- C8 -> C5: not approved yet

## Checks

- Unit: `hooks.json` lists the new hook. Smoke: the script exits 0 with the text on stdout and nothing on stderr, also with empty or broken input and outside git.
- Live: with the plugin loaded from this folder, a session is given an invented needle report, an open finding, a test approval and a plan step, then compacted with `claude -p "/compact <marker>"`. The summary must hold all four and the marker of the user. A second session with none of them must not invent any.
- Live, in a scratch project, with `/cimosa:plan-workflow <topic>` in a new session:
  - a plan reviewed but not approved: the call to AskUserQuestion, read from the transcript, offers both ways to say yes;
  - the user chooses the clean start: `Status: approved` is written, both commands are given, no step starts;
  - an approved plan: it goes to the first step not done without asking for the approval again;
  - an approved plan with a step ticked but not committed: it reviews and commits that step before the next one.
- The tests of the repository do not check the text of the skill, so these live checks are the only evidence for the second change.
