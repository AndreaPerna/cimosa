# Plan preview: research

Date: 2026-12-08

## Problem

Approving a plan today means reading `design.md` and `plan.md` in full. The user wants a clear, visual preview once the plan exists, so they reread and correct only the parts that need them.

## Cimosa today

- The whole flow is text in `skills/plan-workflow/SKILL.md`. No hook or script knows about plans.
- Step 5 asks for approval with AskUserQuestion, with nothing that summarizes the plan. This is where a preview belongs: after the fresh review, so the user sees the corrected plan.
- Approval goes through AskUserQuestion because it keeps the turn open. Ending the turn triggers the end-of-work checks.
- `.html` is not an exempt document in `hooks/scripts/lib/review-exemption.js`, not even under `docs/`. In `full`, an HTML preview saved in the project and not ignored by git would start the checks and the three reviewers.
- `PRIVACY.md` says that Cimosa itself connects to no online service. A preview that loads a library or fonts from a CDN would conflict with it.
- Cimosa has no runtime dependencies beyond Node.js and git.

## Existing tools

Repository facts read from GitHub on 2026-12-08. None of the tools was installed or tried.

| Tool | What it does | Fit |
|---|---|---|
| [Plannotator](https://github.com/backnotprop/plannotator) (Apache-2.0, about 16,900 stars) | Opens a plan, Markdown or HTML file in the browser; the user comments on it and the comments return to the agent. `annotate --gate --json` returns approved, annotated or dismissed | Solves commenting, not the reading load: it shows the document it is given. Needs its own binary. Its automatic plan review is tied to plan mode, which `plan-workflow` does not use, so Cimosa would call `annotate` |
| [visual-explainer](https://github.com/nicobailon/visual-explainer) (MIT, about 11,600 stars) | `generate-visual-plan` writes an HTML plan with diagrams, file map, risks and tests | Solves the visual side. Nine required sections, so still a lot to read. Writes to `~/.agent/diagrams/`. No way to send comments back in the command read |
| [effective-html](https://github.com/plannotator/effective-html) (MIT, about 4,400 stars) | `html-plan` skill: one self-contained HTML file that preserves the source plan | Good rules to borrow: self-contained, separate decisions from assumptions, no invented progress or status. Designed to be paired with Plannotator |
| [Agent-Native Plans](https://github.com/BuilderIO/agent-native) (MIT, about 7,900 stars) | `visual-plan`: structured plan with diagrams, file maps and open questions | Closest to the idea, but the default is a hosted service, with a local-files mode. Too heavy for Cimosa |

## Conclusions

- The two halves exist separately: visual pages, and comments that return to the agent. What is missing is a short page that puts first what needs the user's judgment.
- Recommended: Cimosa makes its own small, self-contained preview from `design.md` and `plan.md`. Markdown stays the only source of truth; the preview is disposable.
- The preview leads with the decisions to confirm, the risks and a before/after diagram. Steps and files stay collapsed. Every item has a short ID (`D1`, `R2`, `S3`) so the user can correct one without rereading the rest.
- A preview can hide something important. The design reviewer does not see it, so the preview must link each item to its section and must not drop decisions or risks.

## Answers from the user (2026-12-08)

- Cimosa makes its own preview. Emphasis on a graphic view made of blocks: isometric SVG drawings in the spirit of [designed-to-scale](https://designed-to-scale.vercel.app/).
- First column: one block per step with its code and title, and a short preview on hover. Second column: decisions, risks and other information, or the full step when its block is clicked.
- The look and the way to write corrections were approved on a draft, now `skills/plan-workflow/preview.html`. Its drawings are original, nothing is copied from the site.
- On by default, turned off per project with a Cimosa command.
- Negligible token use.
- Everything is written in English.
