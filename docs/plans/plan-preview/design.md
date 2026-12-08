# Plan preview: design

Decisions and risks are in `plan.md`, with their codes. The approved look became `skills/plan-workflow/preview.html`.

## Flow

1. Claude writes `plan.md` as today, in a light fixed format.
2. After the fresh review, Claude runs `node "${CLAUDE_SKILL_DIR}/preview.js" <path of plan.md>`.
3. The script reads the plan, fills the page shipped with the plugin, saves it in a new temporary folder, opens it in the default browser and prints one line with the path.
4. Claude asks for approval with AskUserQuestion and names the path. The user approves, or pastes the corrections copied from the page into the free-text answer. Claude reads them as normal text; nothing parses them.
5. With corrections, Claude edits `plan.md`, runs the script again and asks again.

Claude never writes or reads the HTML. The token costs are small, not zero: the format rules in the skill, the codes in the plan, and one command with one line of output each time the page is made.

The skill pre-approves this one command with `allowed-tools`, where `${CLAUDE_SKILL_DIR}` is also replaced ([documentation](https://code.claude.com/docs/en/skills)). Where the grant does not apply, for example under some company settings, the normal permission prompt appears.

## Plan format

```markdown
# Title

Goal in one or two sentences.

## Decisions

- **D1 Title** (S1, S4): what was chosen. Instead: the alternative.

## Risks

- **R1 Title** (S4): what can go wrong and what limits it.

## Steps

- [ ] **S1 Title** (data): one sentence, shown on hover.
  Full description, files and the check that closes the step.
```

- Only the codes decide what an item is: `D`, `R` or `S` and a number. Headings can be in any language and in any order, and steps can be split over several sections.
- The word after a step title picks the drawing: `data`, `logic`, `ui`, `test`, `config`, `docs`, `security`. Any other word, or none, uses `logic`.
- Indented lines belong to the item above.
- The `Status:` line is not shown. Every other section, such as acceptance criteria, is shown under its own heading, open when it is the first one and folded with its number of items otherwise. Nothing in the plan is dropped.
- Only paragraphs, lists, code blocks, inline code and bold are formatted. Anything else appears as plain text.

## Errors

The script stops with the line number and no page when a step would be lost or misread: no steps, a checkbox without a step code in a section that has steps, a `D`, `R` or `S` item it cannot parse, a repeated code, or a reference to a step that does not exist. Claude fixes the named lines and retries once. If it still fails, Claude tells the user that the preview is not available and why, then asks for approval on the Markdown files. The same happens with any other script error: the preview never blocks the work.

## Page

- One HTML file with inline CSS, JavaScript and SVG. No network. The page declares `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'` in a `<meta>` tag. Inline script is needed because it is a single file; the escaping below is what keeps plan text from running.
- The plan is embedded as JSON with `<` escaped and shown through `textContent`, so text in a plan cannot run as code.
- Left: steps in order along a path that turns at the end of each row. Labels carry code and title; small pins show the linked decisions and risks. With many steps the drawing keeps a readable size and scrolls.
- Right: decisions and risks first, the rest folded. Clicking a block shows the whole step with its linked decisions and risks.
- Steps ticked in `plan.md` have a green check mark, the thread is colored up to the next step to do, and the right side starts with the number of steps done. When a session resumes a plan with some steps done, the skill opens the page again.
- Every decision, risk and step has a correction field. One button copies them as `D1: text` lines. They are not saved: closing the page loses them.
- Keyboard use, visible focus, reduced motion, light and dark theme, one column on narrow windows.
- All the text of the page itself is in English, like the rest of Cimosa. The content of the plan is shown as written.

## Opening the page

`explorer.exe` on Windows by its full path, `open` on macOS, `xdg-open` on Linux, without a shell. The exit code is ignored: `explorer.exe` returns 1 even when it works. When `SSH_CONNECTION` is set, or on Linux when both `DISPLAY` and `WAYLAND_DISPLAY` are missing, the script only prints the path. `--no-open` does the same and is used by the tests.

The folder comes from `fs.mkdtemp`, so only the current user can read it on macOS and Linux. Each run deletes the preview folders older than a day.

## Turning it off

`planPreview` in `.cimosa/config.json`, `true` when missing. `/cimosa:plan-preview on|off` changes it the way `/cimosa:level` changes the level. It is user-only, so its description does not take up context. The script uses the first `.cimosa/config.json` found from the folder of the plan upwards, read with `hooks/scripts/lib/config.js` from the same plugin. With no file, invalid JSON or a value that is not true or false, the preview stays on. When it is off the script prints `Plan preview is off` and makes nothing. The skill does not need to read the config.

In a project without a config, the command creates the file with the default level and this field only. Copying the template of `/cimosa:level` would ask for one more permission. As with any config without commands, the usual notices about missing commands appear at session start.

## Left out

- Live updates, a local server, and comments sent straight to Claude.
- Previews of `research.md` or `design.md`.
- A setting for all projects.
