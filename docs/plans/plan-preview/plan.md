# Plan preview

Status: approved (2026-12-08)

Before approving a plan, the user sees it as a page of isometric blocks and rereads only the parts that matter. Read `research.md` and `design.md` first.

## Decisions

- **D1 A script makes the page** (S1, S2, S4): Claude only runs a command, and the page always matches `plan.md`. Instead: Claude writes the page or its data each time, with more tokens and possible differences from the plan.
- **D2 A light fixed format for plans** (S1, S5): codes such as `D1` and `S3` let the script read the plan. Instead: free Markdown, which a script cannot read reliably.
- **D3 Decisions and risks live only in plan.md** (S5): `design.md` refers to their codes, so nothing is written twice. Instead: repeat them in both files.
- **D4 The page is saved outside the project** (S4): a temporary folder, so it never enters git or starts the checks in `full`. Instead: next to the plan, which needs a new review exemption for HTML.
- **D5 Corrections are copied and pasted** (S2, S5): no server to run. Instead: a local server that sends them to Claude.

## Risks

- **R1 The preview hides something important** (S1): a short page can make a user approve what they did not see. Acceptance criteria start open, the other sections show how many items they hold, and the script stops on items it cannot read.
- **R2 Text in a plan runs as code** (S2): a plan can quote text from anywhere. It is escaped, never inserted as HTML, and the page cannot use the network.
- **R3 The page does not open** (S4): remote sessions and some Linux systems have no browser. The path is always printed and approval goes on without the page.
- **R4 Only tried on Windows** (S4): opening on macOS and Linux is covered by tests of the chosen command, not by real use.

## Acceptance criteria

- With no configuration, `/cimosa:plan-workflow` opens the page before asking for approval. Checked in one real session on Windows.
- After `/cimosa:plan-preview off`, the script makes no page in that project.
- `skills/plan-workflow/SKILL.md` grows by at most 1,200 bytes from the 1,736 of commit 8f8e73d, and a run that makes the page prints one line.
- Every step, decision, risk and other section of `plan.md` is in the page.
- Code, page text, skills, tests and documentation are all in English.
- The page makes no network request and leaves no file in the project.
- `node --test tests/hooks` passes after every step.

## Steps

- [x] **S1 Read the plan** (logic): Turns `plan.md` into data, or stops with the line to fix.
  `parsePlan(text)` in `skills/plan-workflow/preview.js`, following the format and the errors in the design.
  Tests in `tests/hooks/plan-preview.test.js`: a full plan, headings with other names, indented text, Windows line endings, unknown sections kept, and one case for each error. Run it by hand on this `plan.md` too.
- [x] **S2 The page** (ui): The approved draft becomes the template that the script fills.
  Copy `docs/plans/plan-preview/mockup.html` to `skills/plan-workflow/preview.html`, replace the example data with a placeholder, and add `renderPage(plan)` with the security policy and the basic Markdown formatting. All its own text is in English.
  Tests: `</script>` and `$&` in a plan stay plain text, the policy is the one in the design, and no `src` or `href` points outside the page.
- [x] **S3 Readable at every size** (ui): The drawing works with few or many steps, in any theme and from the keyboard.
  Scrolling map for long plans, and pins kept away from the labels of nearby blocks.
  Check in a real browser with 1, 7 and 20 steps, light and dark, narrow window, reduced motion and keyboard only. Then delete `mockup.html`.
- [x] **S4 Command and setting** (config): One command makes and opens the page, unless the project turned it off.
  `planPreview` in `hooks/scripts/lib/config.js` and `schema/config.schema.json`, with a warning when it is not true or false.
  Command line of `preview.js`: find the config, clean old folders, create the new one, write, open, print one line. First check on Windows that `explorer.exe` opens the page in the browser.
  Tests: on by default, off, invalid value, broken config, `--no-open`, cleanup, no file left in the project, and the open command chosen for each system.
- [x] **S5 Planning skill** (docs): The skill writes plans in the new format and shows the page before approval.
  Update steps 3 and 5 of `skills/plan-workflow/SKILL.md` and add `allowed-tools` for this one command. Measure its growth against the limit.
  In a real session, check that the page opens before the approval, without a permission prompt, and that pasted corrections reach the plan.
- [x] **S6 On and off command** (config): `/cimosa:plan-preview on|off` changes the setting of the project.
  New user-only `skills/plan-preview/SKILL.md`, modeled on `skills/level/SKILL.md`. Add it to the user-only test in `tests/hooks/skills.test.js`.
- [x] **S7 Documentation** (docs): Users learn what the page does, how to turn it off and what is stored.
  `README.md`, `docs/reference.md`, and `PRIVACY.md` for the temporary copy of the plan. The version and the changelog stay with `/cimosa:release`.
- [x] **S8 Progress of the work** (ui): A resumed plan shows which steps are done.
  Added on request during the work. The state comes from the checkboxes in `plan.md`; the skill opens the page when it resumes a plan with some steps done.
  Tests: ticked and open steps are told apart. Check in a browser with none, some and all steps done.
