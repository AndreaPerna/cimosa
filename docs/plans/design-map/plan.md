# Plan: design map

Status: approved

Show, before you approve a plan, a drawing of how the feature will work and what changes compared to today. The drawing is a tab of the plan preview and comes from a short `## Map` section in `design.md`. Both the plan and the design get one new look, taken from the logo: a red thread that sews.

## Decisions

- **D1 The map lives in design.md** (S2, S6): the technical description is already there, and `plan.md` stays short. Instead: a section of `plan.md`.
- **D2 dagre computes the positions, in the script** (S1, S3): 51 KB, MIT, included in the plugin, and the page gets only coordinates. Instead: Mermaid (2.7 MB), an external plugin, or a simple grid of ours.
- **D3 At most 15 components** (S2, S6): small parts are grouped, so the drawing stays readable. Instead: up to 30 in areas, or no limit.
- **D4 A broken map does not hide the plan** (S3, S5): after one retry the page opens with the plan and a notice. Instead: no page until the map is right.
- **D5 The page opens on the Design tab** (S5): first how it works, then the steps. Instead: open on the plan, or both one above the other.
- **D6 The map is written from 3 connected components up** (S6): small changes stay light. Instead: always, or only on request.
- **D7 One look for both, a red thread that sews** (S3, S4, S5): it comes from the name and the logo, with few abstract signs. Instead: a metro map, which has nothing to do with Cimosa, fabric and buttons, isometric drawings or flat cards.
- **D8 The plan line goes and comes back** (S4): at most 5 steps per row, on the way back too, so the space is used. Instead: every row from left to right with an empty return, or a vertical line.
- **D9 One movement, when the page opens** (S4, S5): then only what the reader touches moves. Instead: needles always running on the links, or no movement.
- **D10 Each color has one meaning** (S4, S5): the red of the logo is what is sewn or new, amber is changed, grey is the rest. Instead: the green of today, or one color per flow.

## Risks

- **R1 The map is wrong but looks right** (S2, S6): the script checks codes and steps, and the design reviewer compares the map with the text and the code. An error of meaning can still pass.
- **R2 The drawing is hard to read** (S3, S5): limits on components, titles and labels, space kept for labels, a minimum scale with scrolling, and a check in a browser with 3, 10 and 15 components.
- **R3 Text of the map runs as code in the page** (S5): it goes in as text, never as HTML, and the page still cannot use the network.
- **R4 The included dagre gets old or has a flaw** (S1): it runs only in the script, on text of the project, and its version and origin are written next to it.
- **R5 The new look loses something of today's page** (S4): links between decisions and steps, corrections, keyboard use and long titles are checked one by one against the current page. The drawings of the kinds of step go away on purpose.
- **R6 The movement hides the drawing** (S4, S5): the finished drawing is the starting state of the page, and the movement only plays on top of it.

## Acceptance criteria

- A plan whose `design.md` has no `## Map`, or that has no `design.md`, gives the plan page alone: same data as today, no tabs.
- The map in this folder's `design.md` is drawn with 10 components and 12 links, and no line or component covers a title or a label.
- Every check in the Checks section of `design.md` has a test that names the file and the line.
- With a broken map: exit code 1 and no page; with `--skip-broken-map`, a page with the plan and the reason.
- Today and After, picking a component, its steps and its corrections work with mouse and keyboard, in light and dark.
- A plan of 1, 6 and 12 steps is drawn with whole titles, no step alone on its row when there are more than 5, and the needle at the first step to do.
- All text has a contrast of at least 4.5:1 and lines 3:1, computed by a test from the colors in the page, and nothing moves with reduced motion.
- `node --test tests/hooks` and `claude plugin validate .` pass.

## Steps

Branch: a new one from `main` once the pull request that removes `study` is merged, because both change `CHANGELOG.md` and `docs/reference.md`. Each step ends in a commit. The checks in a browser are done by Claude with the Playwright tools, on pages made with `--no-open`, before the commit of the step.

- [x] **S1 Include dagre** (config): add the library file, its license and its origin.
  Files: `skills/plan-workflow/vendor/dagre.mjs` (the unchanged `dist/dagre.esm.js` of `@dagrejs/dagre` 3.1.5), `vendor/LICENSE.txt` (the `LICENSE` of dagre and of graphlib, which the file includes, plus its `LEGAL` notes) and `vendor/README.md` with version, source and how to update.
  Check: a test imports the file and places two linked boxes. This commit also adds the three documents of this folder.
- [x] **S2 Read and check the map** (logic): turn the section into components and links, or name the wrong line.
  Files: `skills/plan-workflow/map.js` (`parseMap`), `markdown.js` (helpers moved out of `preview.js`, no change of behavior), `preview.js`, `tests/hooks/unit/design-map.test.js`.
  Check: tests first, one per rule in Checks, plus no section, heading in a fence, details, BOM and Windows line endings.
- [x] **S3 Place the map and pass it to the page** (logic): compute positions and paths, and add the map to the page data.
  Files: `map.js` (`placeMap`), `preview.js` (`main`, `--skip-broken-map` in any order with `--no-open`), unit and smoke tests.
  Check: property-style test on generated maps up to 15 components and 30 links, cycles included: components do not overlap, no path crosses the title of a component, no path crosses a label or passes through a component of another link, labels cover neither each other nor a component, everything is inside the drawing area, and each arrowhead points to the end of its link, also in cycles. Smoke tests for no map, good map, broken map and unreadable `design.md`, with and without the option.
- [ ] **S4 Redraw the plan as a seam** (ui): new look of the whole page, with the steps sewn along a line.
  Files: `skills/plan-workflow/preview.html`, `tests/hooks/unit/plan-preview.test.js` (the check that ties the kinds of step to the drawings goes away with the drawings; the safety checks stay as they are).
  Check: the page tests pass; then a real browser with plans of 1, 6 and 12 steps, light and dark, narrow window, keyboard only, reduced motion, next to the current page to see that nothing in R5 is lost.
- [ ] **S5 Draw the Design tab** (ui): tabs, drawing, Today and After, component panel and notice.
  Files: `skills/plan-workflow/preview.html`, `tests/hooks/unit/plan-preview.test.js` (added checks only).
  Check: the page tests pass; then a check in a real browser with maps of 3, 10 and 15 components (the last with 30 links), light and dark, narrow window, keyboard only, and one map with HTML in its text. Also there: no text leaves its space, a step opened from a component scrolls into view, and the Plan tab opens at its start.
- [ ] **S6 Teach the workflow** (docs): tell Claude when and how to write the map, and the reviewer to check it.
  Files: `skills/plan-workflow/SKILL.md` (format in step 3, in its own block after the plan example, because a test reads the first one; in step 5, a plan error and a map error have different last resorts), `agents/design-reviewer.md`.
  Check: a test parses the example in `SKILL.md` with `parseMap`, so the documented format is always valid.
- [ ] **S7 Update the user documents** (docs): describe the map where the preview is described.
  Files: `docs/reference.md` (preview section with the new look, and the limitation that says `design.md` is not in the page), `README.md`, `PRIVACY.md` (the page also holds the map), `CHANGELOG.md` (Added and Changed, Unreleased).
  Check: full tests, `claude plugin validate .`, and the preview of this folder opened once more.
