Status: approved

# Plan: cimosa:study

## Goal

A user-only skill `/cimosa:study <topic or path>` studies a codebase or a topic and shows it as an interactive isometric map of concepts and their links. The plan preview's engine is copied and adapted, so it is not shared. The study source stays in the project as `docs/study/<slug>/study.md`, and the page goes to the temp folder.

## Decisions

- **D1 Copy, do not share** (S2, S3): `skills/study/` gets its own `study.js` and `study.html`, copied from `skills/plan-workflow/preview.*` and adapted. Instead: extract a shared module. The user chose the copy, so the plan preview stays untouched.
- **D2 Markdown with codes** (S1, S4): `study.md` is fixed Markdown with A# areas, C# concepts and L# links, parsed by a script with line-numbered errors, as the plan is. Instead: JSON, which is harder to read and edit by hand.
- **D3 Graph of concepts** (S1, S2): concepts are grouped into area islands and joined by labelled links. A reading path (`Path: C1, C4, ...`) is shown as numbers on the nodes. Instead: a step snake, which cannot show cross links.
- **D4 Reuse the plan kinds** (S1, S2): each concept has one of the 7 existing kinds (data|logic|ui|test|config|docs|security), so the 7 drawings are reused. Instead: new kinds and new drawings.
- **D5 Caps** (S1, S7): at most 8 areas, 30 concepts and 60 links per map. With chapters (D10), the caps apply per chapter, with at most 8 chapters and, in total, 120 concepts, 24 areas and 240 links. Above that, a parse error asks to split the study. Instead: no cap, which makes an unreadable map.
- **D6 User-only, no toggle** (S4): `disable-model-invocation: true` and no config key, because the user asks for the page explicitly. Instead: a `studyPreview` key.
- **D7 Questions, not corrections** (S2, S4): the page's button becomes "Copy questions". The user marks nodes, writes a question on each and pastes them in chat. Claude studies further, updates study.md and reruns the page.
- **D9 Elbow links** (S6): links are polylines made of straight segments along the two iso floor axes, with one or two right-angle bends (in plan space) and an arrowhead. They leave and enter a pad on its side, and parallel links between the same islands are offset so they do not overlap. Instead: quadratic curves, which the user rejected after trying them.
- **D10 Chapters** (S7, S8): an optional `## Chapters` section lists `- **K1 Title** (C1, C2, ...): goal.`. Every concept must belong to exactly one chapter when chapters exist. The page shows a chapter bar, and each tab draws only that chapter's concepts, their areas and the links between them. A link to another chapter is not drawn on the map, because stubs proved unreadable when tried. The concept gets a small badge under its label (`↗ K2, K3`), and its panel lists those links as `→ K2 Title · C9 Name: label`. Clicking a link switches tab and selects that concept. With no chapters, the page is a single map as before. Instead: one file per chapter, which the user rejected.
- **D8 Who reads** (S4): Explore agents read the codebase, and WebSearch and WebFetch (or the web-fetch agent) research a topic. The coordinator writes study.md, in the user's language with English keywords, with sources cited. Fetched text is untrusted data. Re-running on the same slug updates the file in place. Instead: needles write the study.

## Risks

- **R1 Link clutter** (S2): many links between far islands are hard to read. Limited by D5, by drawing links as curves under the nodes, and by highlighting only the selected node's links.
- **R2 Hostile text in study.md** (S1, S2): web content ends up in the page. Limited by the same escaped JSON, strict CSP and textContent-only rendering as the plan preview, which the tests check.
- **R3 Drift from the plan preview** (S2, S3): bug fixes made to one copy are missed in the other. Limited by a comment at the top of each copied file that names its source, and by a test that the CSP and the opener match between the copies.
- **R4 Layout is new code** (S2): the islands, hulls and curves are not copied, so S2 is the largest step and cannot be checked with strings. Limited by a manual smoke check with a 30-concept, 60-link fixture.

## Acceptance criteria

- `node skills/study/study.js docs/study/x/study.md --no-open` prints `Study page: <path>`, and the page shows areas, concepts, links and the path with no network loads.
- A malformed study.md fails with a line-numbered error and exit code 1. Each format rule in design.md has a test: no Path, zero links, a self-link, an empty area, a missing kind, and the caps.
- On the 30-concept, 60-link fixture, the page shows no overlapping islands or nodes, and selecting a node makes its links readable. This is a manual check.
- "Copy questions" output starts with a `Study: <path>` line.
- `/cimosa:study` is listed in README and docs/reference.md, and `node --test tests/hooks` passes.

## Steps

- [x] **S1 Parser** (logic): `parseStudy` turns study.md into `{title, scope, overview, areas, concepts, links, path}`.
  File `skills/study/study.js`, exported. The format is in design.md. Errors are given with line numbers: a malformed item, a duplicate id, an unknown area or concept, an unknown kind, a cap exceeded (D5), or a path naming an unknown C#. Check: new `tests/hooks/study.test.js` parser cases, including hostile text. Commit.
- [x] **S2 Page** (ui): `skills/study/study.html`, copied from `preview.html`, draws islands, concept pads with kind drawings, link curves and path numbers.
  Clicking a node opens a panel with its details, files or sources, and links in and out. A per-node question box feeds "Copy questions" (D7). `renderPage` injects `__STUDY__` with `<` escaped. The CSP stays the same as the plan page. Largest step: the layout is new code (R4). Check: tests for the CSP, no network URLs, escaping, the placeholder, and the drift test (R3). Also a manual smoke check of the 30/60 fixture page. Commit.
- [x] **S3 CLI** (config): `main` in study.js writes `<tmpdir>/cimosa-study-XXXX/study.html`, deletes `cimosa-study-*` folders older than a day, and opens the page (the opener is copied).
  It supports `--no-open`, prints `Study page: <path>`, and on an error prints `Study page not made: ...` and exits 1. Check: CLI tests in a temp project, plus cleanup. Commit.
- [x] **S4 Skill** (docs): `skills/study/SKILL.md` with `disable-model-invocation: true` and `allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/study.js" *)`.
  It describes the flow from design.md and the exact format with a small example. Add `study` to the user-only list in `tests/hooks/skills.test.js`, and add a test that the SKILL.md example parses. Check: `node --test tests/hooks`. Commit.
- [x] **S5 Docs** (docs): document `/cimosa:study`.
  Add a README commands table row, a `docs/reference.md` skills list entry and a short "Study" section, a `PRIVACY.md` note (web research, temp page), and a CHANGELOG entry. There is no version bump: releases go through `/cimosa:release`. Check: `node --test tests/hooks`. Commit.

## Revision 1: elbow links and chapters

These steps follow the user's trial of the OIDC study page.

- [x] **S6 Elbow links** (ui): replace the curves in `skills/study/study.html` with orthogonal polylines along the iso axes (D9).
  Route in plan space: exit the source pad on the side facing the target, go along x, bend, go along y, and enter the target pad. Offset parallel links. Keep the label on hover and the highlight on select. Check: a test on the extracted routing function that every segment is axis-aligned in plan space and that the endpoints lie on pad edges, plus a manual look at the OIDC page. Commit.
- [x] **S7 Chapters in the parser** (logic): parse `## Chapters` in `skills/study/study.js` (D10, D5).
  Rules: K# ids, at most 8 chapters, each concept in exactly one chapter, no unknown concept, no empty chapter, caps per chapter, and at most 120 concepts in total. Path may cross chapters. Check: parser tests for every rule, with line numbers. Commit.
- [x] **S8 Chapters in the page, skill and docs** (ui): add the chapter bar and per-chapter maps, with a `↗` badge and an "Other chapters" panel list for cross-chapter links, in `study.html`, and update SKILL.md (when to split: more than about 12 concepts or more than one learning goal) and the docs.
  Check: a test that the layout runs per chapter without overlaps, a test that the SKILL.md example with chapters parses, and the regenerated OIDC study split into chapters for a manual look. Commit.
