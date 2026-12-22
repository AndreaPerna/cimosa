# Research: design map

## What exists

- `skills/plan-workflow/preview.js` (191 lines) reads only `plan.md`. `parsePlan` returns title, goal, decisions, risks, steps and other sections; `renderPage` puts that JSON in `preview.html`; `main` takes the plan path and one option, `--no-open`. Its errors say `line N: ...` without a file name.
- `skills/plan-workflow/preview.html` (433 lines) draws the steps in one SVG (`#map`) and the details in a side panel. `correction(id, steps)` and the copy button work with any code, so new codes need no change there. `renderPanel` is the one place that chooses what the panel shows.
- The page loads nothing from the network. Tests check its exact CSP and forbid `src`, `href`, `innerHTML`, `eval` and any URL except the SVG namespace.
- The page is tested by string checks only: there is no DOM or browser test. One test parses the first `markdown` block of `SKILL.md` as a plan.
- `design.md` files are free text. The preview design left them out without giving a reason; its research had suggested a before/after diagram.
- The removed `study` skill had a link router (about 35 lines) but no layout that follows the direction of the links.

## External help

Checked on 2026-12-22.

| Option | Finding |
|---|---|
| Diagram plugins (Stratosphere, Diagrams, Diagram Motion, mermaidiff and others) | They make a separate drawing or use a remote service. Nothing goes in our page, and every user would have to install one |
| Mermaid 13.0.0, MIT | 2.7 MB in one file. It owns the drawing, so clicks, before/after and corrections get harder |
| elkjs 0.12.2, EPL or GPL | 1.6 MB |
| `@dagrejs/dagre` 3.1.5, MIT | 51 KB in one file. It only computes positions |

Tried with dagre 3.1.5 on Node 26, Windows:

- `dist/dagre.esm.js`, renamed `.mjs`, loads alone with `import()`. `dagre.cjs` does not: it needs `@dagrejs/graphlib`.
- The file has no `eval` or `new Function`.
- 5 boxes with a cycle took 10 ms, 20 boxes 7 ms. The same input gives the same positions.
- Unconnected boxes work.
- Link points can fall outside the size dagre reports (a `y` of -30 was seen), so the drawing area must be computed from the boxes and the points.

## Answers from the user

- Technical design only, no interface mockups and no new command.
- The map shows first of all how the finished feature works, unchanged parts included.
- At most 15 boxes. Written when the design has at least 3 connected components.
- If the map has an error that Claude cannot fix, the page shows the plan and says why the map is missing.
- With a map, the page opens on the Design tab.

## Look

The current page, seen in a browser with this plan: the steps run in a snake and come back from right to left, a long title is cut, and labels, codes and arrows cover each other.

Looks drawn for both the plan and the design, and what the user said:

1. Isometric, metro map, flat cards. Metro was chosen for its clarity, then dropped because it has nothing to do with Cimosa. Its layout stayed: a line that wraps, with steps on the way back too, and one movement when the page opens.
2. The fabric band of the logo with buttons and a realistic needle. Right subject, too literal: no filled band, no buttons, more abstract signs.
3. Three abstract versions of the red thread. The one with the running stitch was chosen. It is `look.html`.

A throwaway prototype drew the map of this folder with dagre (10 components, 12 links, 1219 x 324) and a made-up one with 15 components, 18 links and a cycle (1374 x 876). Both were readable. It showed that:

- lines must leave a component horizontally past the width of its title, or they cross it;
- heights that differ by less than 6 px must be made equal, or the line looks crooked;
- the arrowhead must follow the direction of the link, because links of a cycle run from right to left;
- the space that worked is 26 px between components and lines and 52 px between ranks.
