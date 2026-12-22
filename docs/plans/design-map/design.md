# Design: design map

The plan preview gets a second tab, Design, that draws how the feature will work. It comes from an optional `## Map` section of the `design.md` next to `plan.md`. Without that section the page has only the plan. Both drawings share a new look, a red thread that sews, that replaces the isometric one.

## Map

- **C1 plan-workflow skill** (changed; S6): tells Claude when and how to write the map.
- **C2 design.md** (changed; S6): can hold a `## Map` section.
- **C3 plan.md** (same): goal, decisions, risks and steps.
- **C4 Design reviewer** (changed; S6): compares the map with the text and the steps.
- **C5 preview.js** (changed; S2, S3): reads both files and makes the page.
- **C6 map.js** (new; S2, S3): reads the map, checks it and computes the positions.
- **C7 dagre** (new; S1): places boxes and links.
- **C8 Plan tab** (changed; S4): draws the steps as a seam.
- **C9 Design tab** (new; S5): draws the components, today and after.
- **C10 Side panel** (changed; S4, S5): details and corrections of the picked item.
- C1 -> C2: writes
- C1 -> C3: writes
- C2 -> C4: is reviewed by
- C3 -> C4: is reviewed by
- C2 -> C5: map section
- C3 -> C5: plan
- C5 -> C6: section and step codes
- C6 -> C7: boxes and links
- C5 -> C8: steps
- C5 -> C9: placed map
- C8 -> C10: picked step
- C9 -> C10: picked component

## Format

The section above is a real example. Two kinds of line:

- Component: `- **C1 Title** (status; S1, S2): one sentence.` The status is `new`, `changed`, `removed` or `same`. Indented lines below it are details.
- Link: `- C1 -> C2: label`. The label is optional, and a link has no detail lines. A link is new or removed when one of its ends is; between two other components, write `- C1 -> C2 (new): label` or `(removed)`.

The section goes from a heading that is exactly `## Map` to the next heading of level 1 or 2. A heading inside a code fence does not count. Two such sections are an error. With another heading there is no map, and the tab does not appear.

## Checks

The script refuses the map, naming `design.md` and the line, when:

- a line of the section is neither a component, a link, a detail nor blank;
- a component or a link is indented, because it would be read as a detail and disappear;
- a code is used twice, or a link points to itself or to a missing component;
- two links have the same start and end, whatever their labels: when only the content of a link changes, the label says so;
- a step is not in the plan;
- a `new`, `changed` or `removed` component has no step, or a `same` one has some;
- a link marked `(new)` or `(removed)` contradicts its ends, or any link joins a new and a removed component;
- there are no components (the error names the heading line) or more than 15, there are more than 30 links, a title is longer than 30 characters or a label longer than 40.

The map is looked for only in the `design.md` next to the plan; the skill says so, for projects that keep plans elsewhere. The minimum of 3 components is guidance for Claude, not a check. An empty or missing `design.md`, or one without the section, is not an error.

## Errors (D4)

1. The first run with a bad map makes no page and prints the error, as for a bad plan. No half page opens in the browser.
2. Claude fixes the line and retries once.
3. If it still fails, Claude adds `--skip-broken-map`. The page opens with the plan only and a visible notice with the reason.

The option covers everything that concerns the map: its text, a `design.md` that cannot be read, and a failure of dagre. Errors without a line name only the file. The question that asks for approval also says that the map is missing. A bad plan stops the page as today, with or without the option.

## Script (D1, D2)

- The shared reading helpers of `preview.js` (fences and text blocks) move to `markdown.js`, used by both scripts, so that neither needs the other in a circle.
- `map.js` has two functions. `parseMap(source, stepIds)` returns `null` without a section, or `{components, links}`. `placeMap(map)` adds the position of each box, the path of each link, the place of each label and the size of the drawing.
- Dagre runs in Node, not in the page. The page receives coordinates and stays free of third-party code; its CSP does not change.
- Components flow from left to right. The space of each follows its title, and each label has its own space on a horizontal stretch, so labels do not cover titles. Dagre gives the points to pass through; `map.js` turns them into horizontal stretches and diagonals. The script cannot measure the font, so it reserves a generous width per character and the page measures each text when its tab is first visible and squeezes with `textLength` only the ones that are too long.
- The drawing area is computed from components, labels and paths.
- The positions are the same today and after, so nothing moves when the view changes.
- The package has no CommonJS file that works alone, so dagre is loaded with `import()`. That is asynchronous, so `main` becomes asynchronous. Its output and exit codes stay the same.

## Look (D7, D9, D10)

Both tabs are drawn as sewing, from the name and the logo of Cimosa: a selvedge with a red thread. The plan is a seam, and what is done is sewn. The design is made of threads between components. `look.html` in this folder is the approved draft, made with the real map; the few signs are abstract, with no buttons, fabric or filled bands.

- **Colors.** Each has one meaning, in both tabs and in the side panel. All text reaches a contrast of 4.5:1 on the background and on the side panel, which has the same background; lines and signs reach 3:1. The grey of the lines never colors text.

  | Meaning | Light | Dark |
  |---|---|---|
  | Background | `#f3f4f6` | `#171b24` |
  | Text, and the needle | `#14171d` | `#f2f3f5` |
  | Secondary text | `#5a626e` | `#a6aebb` |
  | Unchanged, or still to do | `#78818e` | `#7d8797` |
  | Red thread: sewn, or new | `#c0392f` | `#f0614f` |
  | Changed | `#8a5300` | `#e9b04a` |
  | Dividers, decoration only | `#dcdfe4` | `#2a303c` |

- **Plan.** Done is a red running stitch, 4 px thick with rounded ends. Still to do is a line of small grey dots, like the marks where the needle will pass. Each step is a short slanted stitch across the line, red when done and grey when not.
- **Needle.** A small filled shape, pointed in front, with the red thread in its eye. It lies on the line just before the first step to do and points the way.
- **Design.** Links are stitched lines, 3.5 px, red when new and grey otherwise. A component is a sign with a gap around it: a dot for unchanged, a slanted stitch for changed, a cross stitch for new, a dashed cross for removed. The title is below, always whole, and the status is below the title in words.
- **Paths.** They leave and reach a component horizontally, past the width of its title, so they never cross a title. Links that start or end at the same component share the stretch next to it. A line never passes through a component that is not its own. This holds by construction: a path crosses the whole column of a component or a label flat, and changes height only between columns.
- **Direction.** A small open arrowhead after the label points to the end of the link, also when the link runs from right to left.
- **Type.** The system font of today, with no download. Titles 15 px semibold, notes 13 px. Only a wide map is made smaller, down to titles of 13 px and notes of 11 px; beyond that it scrolls.
- **Movement.** Once, when the page opens, the needle runs along the line for about one second and leaves the stitches behind it; on the Design tab the threads are sewn the same way. After that only what the reader touches moves: Today and After fade the links in and out. With reduced motion nothing moves. The drawing is complete and usable even if the movement does not run.

The isometric drawings, their gradients and the floor grid go away.

## Page

- Two buttons, Design and Plan, above the drawing. They appear only with a map, and Design is selected first (D5).
- The drawing never shrinks below a readable scale: a wider one scrolls sideways inside its own area, on any screen. A drawing sets its starting scroll when it is first visible, not at load, because a hidden element has no size.

Plan tab (D8):

- The line fills the width of the drawing, with at most 5 steps per row. At the end of a row it bends down and comes back, with steps on the way back too, so no stretch is empty. The steps are shared evenly among the rows, so that none is left alone: 7 steps make 4 and 3.
- Rows alternate direction, and the needle faces the way of its row. Codes and order make the way clear, so there are no arrowheads. The keyboard follows the order of the steps.
- The bends stay outside the width of the titles.
- Step titles have no length limit. They wrap inside the width of their place on the line, as HTML text in the drawing like today, but without the cut after two lines: a row is as high as its tallest title. The page computes this when the tab is first visible and when the window changes width.
- The stretch that leads to the first step to do is sewn up to the needle. If a later step is already done, its sign is red but its stretch stays dotted. With no step done, a short sewn start leads to the needle at the first step. With every step done the whole line is sewn and there is no needle.
- Below each title are the codes of its decisions and risks, all of them, on more lines if needed. Pointing at a step or focusing it shows the text of the step, like today. The kind of step (data, logic, ui and so on) is written in the side panel.

Design tab:

- The panel stays at the side while the whole drawing fits beside it with titles of at least 13 px; otherwise the drawing takes the full width and the panel goes below it. The drawing then takes at most 60% of the window height and scrolls inside that, and the panel is set in up to three columns.
- Two buttons, Today and After. After is selected first. Today hides what is new and shows the rest as unchanged. After colors new and changed components and shows removed ones dashed.
- Pointing at or picking a component keeps its links in full color and fades the others, so that shared stretches stay readable.
- Picking a component, by click, Enter or Space, shows in the side panel its sentence, details, links in and out, steps and a correction field. A step there opens the Plan tab on that step.
- The links listed in the panel make them readable without the drawing.

Both:

- With nothing picked, the panel shows decisions, risks and the other sections. Pointing at a decision highlights its steps on the Plan tab and the components of those steps on the Design tab.
- Each tab keeps its own selection. If the picked component is new and the view changes to Today, the selection is cleared. In Today the panel lists only the links that exist today.
- Corrections on components are copied with the others, as `C2: text`.
- The page text is in English, like today.

## Limits

- Claude writes the map, so it can be wrong or incomplete. The checks only cover its form and its codes. The design reviewer compares it with the text, the steps and the code.

## Left out

- The text of `design.md` in the page: the map gives the picture and the file has the details.
- Groups of components, more than one map per design, moving boxes by hand, zoom.
- A config option for the map: `/cimosa:plan-preview off` turns off the whole page.
- Interface mockups.
