# Cimosa reference

How every rule behaves, how to configure it, and the limits to know before relying on it. For an overview and the installation, see the [README](../README.md).

Developed and used on Windows 11. The automated hook tests also pass on macOS and Linux; real sessions there have not been tried.

## Prerequisites

- Node.js: the enforcement hooks run on Node. Without it the plugin checks nothing, and shell and file calls are blocked (see Levels). Tested with v26.13.1; no minimum version has been established.
- git: needed for diff tracking and the review gate. Outside a git repository the Stop checks always run in `full` and the review gate is off.
- Recommended: the `ponytail`, `context7`, `playwright` and `modern-web-guidance` plugins (see Companion plugins).
- Recommended: the official LSP plugins from `claude-plugins-official` for code navigation (`typescript-lsp`, `pyright-lsp`, `rust-analyzer-lsp`, `gopls-lsp`, ...).

## Levels and `/cimosa:level`

- `lite` (default when the config is missing or invalid): guidance plus the security blocks, which are always on.
- `full`: also formatter after edits, lint, typecheck, architecture and test checks at the end of every turn that changed code, confirmation before the file tools edit `.claude/settings*.json`, `.claude/agents/` or the plugin directory, and mandatory review (anti-cheat judge plus two reviewers), except when only documents or exempt config files changed (see Stop checks).

Change the level with `/cimosa:level lite` or `/cimosa:level full`. The edit of `.cimosa/config.json` asks for your confirmation, at both levels, because the hooks run the commands written there. Only you can run the command. Hooks read the level on every call, so a change applies immediately; only the session start message is updated at the next session.

Security blocks, active at both levels. When one of these hooks cannot run (Node missing, unreadable input, script error, timeout) the call is blocked (`onFailure: "block"`, needs Claude Code 2.1.295 or later; older versions let the call through when the hook cannot start or times out):

- Shell commands (`Bash`, `PowerShell` and `Monitor` tools): recursive deletion of a root, home or working directory or of one that contains them; `git push` with force, `--mirror` or `--prune`, or deleting a remote branch, `git reset --hard`, forced `git clean`, forced branch deletion; publish, deploy and production migration commands; reading sensitive files with common commands. For PowerShell this includes cmdlet aliases and abbreviated parameters, `Get-ChildItem ... | Remove-Item`, `Select-String`, `Copy-Item`, `[IO.File]` reads, the call operator, here-strings and `-Command` of a nested shell. For Bash it includes commands on several lines, command substitutions, heredocs run by a shell, `eval`, and wrappers such as `sudo`, `env`, `timeout` and `xargs`; text that no shell runs, such as a commit message or a file written with a heredoc, is ignored.
- Sensitive files through the file tools: `.env` and `.env.*` (except names ending in `.example` or `.sample`), `*.pem`, `*.key`, `id_rsa*`, `credentials*` and anything under `.git`, also when reached through a symbolic link or a junction. Searches whose glob is aimed at these files, such as `.env*` or `*.{pem,key}`, are blocked too.
- The state that Cimosa keeps (see Stop checks), through the file tools or a shell command that names the plugin data directory, from any project.
- Commits whose message contains `Co-Authored-By` or AI attribution, also when `gh pr merge` or `gh api` writes them.
- GitHub through the `gh` CLI: deleting repositories, releases, issues, secrets and other resources, `gh repo sync --force`, and `gh api` calls that delete or set `force=true`. Merging a pull request with `--delete-branch` is allowed.

## Configuration

`.cimosa/config.json` in the project root:

```json
{
  "level": "full",
  "commands": {
    "format": "npx prettier --write {file}",
    "lint": "npm run lint",
    "typecheck": "npx tsc --noEmit",
    "test": "npm test",
    "architecture": "npx depcruise src"
  },
  "testPaths": ["tests/**", "**/*.test.ts", "**/*.spec.ts"],
  "testShape": "pyramid",
  "planPreview": true,
  "release": {
    "checks": ["npm run e2e"],
    "steps": ["Bump the version in package.json", "Add a CHANGELOG.md entry from the commits since the last tag"],
    "publish": ["git push", "Tag the version and push the tag", "Create the GitHub release from the CHANGELOG.md entry"]
  }
}
```

- `{file}` in `format` is replaced with the edited path, quoted as one argument. On Windows a file whose name contains `%` is not formatted, with a notice. A missing command disables its rule with a warning.
- `release` (optional, read only by `/cimosa:release`): `checks` are extra commands run after the standard ones, `steps` are the release edits to apply, `publish` is what makes the release public, as commands or sentences in order. Hooks ignore it.
- `testPaths` marks the test files: in `full` a change to one is always reviewed, even when it has a document extension. Cimosa does not ask before test files or dependency manifests are edited, or packages installed: only Claude Code's own permissions apply.
- `testShape` (optional): `"pyramid"` (default) or `"diamond"`; any other value warns and falls back to `pyramid`. It sets the test level `test-first` and `reviewer-tests` expect: pyramid favors unit tests (suite target about 80% unit tests), diamond favors integration tests (about 70% integration tests). The targets are guidance and nothing measures them; the session start message states the shape. Projects that follow the trophy shape write `"diamond"`.
- `planPreview` (optional, on by default): `false` turns off the visual preview of plans (see Plan preview).
- Not configurable: sensitive files, destructive and publish/deploy commands.

## Skills and agents

Skills (`/cimosa:<name>`; those marked "user-only" cannot be invoked by the model):

- `cimosa-rules`: core development rules and what applies at each level.
- `plan-workflow`: research, plan, implement for non-trivial features, with a reviewed design doc and a visual preview of the plan.
- `test-first`: a reproducing test before the code, for bug fixes and behavior changes.
- `property-testing`: property-based tests with Hypothesis or fast-check.
- `e2e-playwright`: end-to-end browser tests with Playwright.
- `review`: the review gate, with the judge and the two reviewers. In `lite` it runs only on request, records no verdict and blocks nothing; the reviewers read the work since the main branch (`origin/HEAD`, else `main` or `master`), committed or not. On the main branch that is what is not pushed, or not committed when there is no remote or no main branch is found.
- `level` (user-only): set the level.
- `plan-preview` (user-only): turn the visual preview of plans on or off.
- `release` (user-only): prepare a release commit.
- `security-audit` (user-only): vulnerability review of a codebase.

Agents. The needle is the only one that writes; the others are read-only:

- `needle`: investigates and writes the code and the tests for the main session, on Sonnet, from a brief by goal; it reports the cause, the files changed, the test command with its summary lines and open questions. Each brief goes to a new needle with the previous report. The main session edits only documents, exempt config files and files outside the project: the file hook denies its other edits.

The main session is a coordinator and reads no project code:

- Denied to it: Read of non-exempt project files, any Grep inside the project unless its path is an exempt file, and the shell readers (`cat`, `head`, `Get-Content`, ...) that name such a file. Allowed: documents, exempt config files, files outside the project, Glob, `git status`, `git diff`. Subagents are not restricted.
- Questions about the code go to `Explore` (launched with `model: "sonnet"`); changes go to the needle. The coordinator looks at `git diff --stat` before the full diff, copies the test evidence from the needle's report, and commits after the review.
- A pre-agent hook sets `run_in_background: false` on its `Agent` calls, so each agent runs in the foreground.

- `anti-cheat-judge`: reads only the diff and looks for test gaming and special-casing.
- `reviewer-correctness`: correctness and security of the diff, checked against the rules stated in the project's spec and plan documents.
- `reviewer-tests`: test quality and coverage of the changed behavior, with a direct test for each stated rule the change touches.
- `design-reviewer`: reviews a design doc and plan before implementation; not part of the Stop gate.

## Plan preview

Before asking you to approve a plan, `/cimosa:plan-workflow` opens it in your browser. The steps sit on a line that goes and comes back, at most 5 on each row, with the decisions and the risks beside it. A red thread is sewn up to the first step to do, where its needle lies; the rest of the line is dotted. Point at a step or focus it to read its text, click it for the whole step. To change something, write a correction next to a decision, a risk, a step or a component of the design, copy all of them with one button and paste them as your answer.

- When a session resumes a plan with some steps done, the page opens again: those steps have a red stitch and the line is sewn up to the next one to do. It shows the plan at that moment and does not update itself.
- A script makes the page from `plan.md`. Claude does not write or read it, so it costs few tokens: the format rules in the skill, one command and one line of output.
- The script reads items written as `- **D1 Title** (S1): text` for decisions, `R1` for risks and `- [ ] **S1 Title** (kind): text` for steps. The kind (`data`, `logic`, `ui`, `test`, `config`, `docs` or `security`) is shown in the panel of the step. Every other section of the plan is shown under its own heading. If an item cannot be read, the script names the line and makes no page.
- The page is one file that loads nothing from the network. It is saved in the temporary folder of your system, never in the project, and the next preview deletes the ones older than a day.
- Corrections are not saved: copy them before you close the page.
- Over SSH, or on Linux without a screen, the page is made but not opened: use the path that Claude gives you.
- The skill pre-approves this one command. If you answer after the turn has ended, Claude Code may ask for your permission again.
- `/cimosa:plan-preview off` turns it off for the project, `on` turns it back on. The edit of `.cimosa/config.json` asks for your confirmation.

### Design map

When a change touches 3 or more connected components, Claude also writes a `## Map` section in the `design.md` next to the plan: the whole flow, unchanged parts too, at most 15 components and 30 links. The page then opens on a Design tab, before the Plan tab. Without a map there are no tabs.

- Each component is a sign, with its status in words below the title: a dot for unchanged, a slanted stitch for changed, a cross stitch for new, a dashed cross for removed. Links are stitched threads, red when new, with a small arrowhead for their direction.
- After, selected first, shows the design as it will be, with removed parts dashed. Today hides what is new and shows the rest as unchanged.
- Pick a component, with the mouse or the keyboard, to read its details, links and steps, and to write a correction, copied as `C2: text`. A step there opens it on the Plan tab.
- A map too wide to sit beside the panel takes the full width and scrolls, with the panel below.
- If the map has an error, the script names the line of `design.md` and makes no page. If Claude cannot fix it, it runs the script with `--skip-broken-map`: the page has the plan and a notice with the reason. The other option, `--no-open`, makes the page without opening it.

## Long sessions

- **Compaction.** When Claude Code compacts a session, by itself or with `/compact`, a hook tells the summary what to keep: the last needle report, the reviewer findings still open, what you approved or decided, the plan and the step in progress. It adds to what you write after `/compact`, works at both levels and never blocks the compaction.
- **Clean start.** When you approve a plan you can continue in the same session or start clean. For a clean start Claude marks the plan as approved, stops and gives you two commands to type: `/clear`, then `/cimosa:plan-workflow <topic>`. The new session works from the files, so what was said but not written in the plan is gone.
- **Resuming a plan.** `Status: approved` at the top of `plan.md` is what tells a new session not to ask again. A step counts as done when it is ticked and committed: one that is only ticked is reviewed and committed first. If the plan changes in substance the line is removed, and Claude asks for your approval again.

## Release and security audit

Both commands are user-only: the model cannot invoke them.

- `/cimosa:release`: preflight, checks (`commands` plus `release.checks`), dependency audit with tools already installed, an optional security audit (it always asks), the `release.steps` edits and one release commit. Then, if `release.publish` is set, it shows the exact commands and runs them only after you confirm; without it, or without your confirmation, it stops and prints what is left to do. Publish commands that the security hooks block, such as `npm publish`, are always left to you. In `full` the review runs before publishing.
- `/cimosa:security-audit [quick|standard|deep]`: Cloudflare's security-audit skill, vendored from `cloudflare/security-audit-skill` (MIT). Optional profile argument (`quick|standard|deep`), otherwise the upstream planning rules apply; the report is written outside the repository. Origin, pinned commit and local edits are in [UPSTREAM.md](../skills/security-audit/UPSTREAM.md).

## Stop checks

At the end of a turn that changed code, in `full`, the Stop hook runs lint, typecheck, architecture and test, asks the final message to show the test command and its output (copied from the needle's report; when the hook's own test run passes, a missing command does not block), then requires a PASS from the judge and the two reviewers on the reviewable part of the current diff.

- Turns without changes: a question, or a turn that writes only documents (the exempt documents below), runs no checks and no review. The code is compared with its state when you sent the prompt; everything except those documents counts, `.cimosa/config.json` included, and committing earlier work is not a change. If earlier changes are still not validated the turn ends with a one-line warning, and the next turn that changes code checks all of them. An interrupted turn, or one that ends while a subagent is running, stays open: its changes count in the next turn.
- Projects: the checks cover every `full` project where the session received a prompt, plus the one of the current directory. Moving to another directory does not skip them.
- What counts as validated: the exact content of every changed file, including binary and sensitive ones. Reviewers do not see sensitive files, only how many changed.
- Files changed while the checks run: the checks run once more, and the review applies to the result. If they change files again, the turn continues with a warning.
- Starting point: changes are compared with the last validated commit. It moves to the latest commit only when what was committed is what was checked. If it is lost (for example the commit no longer exists), the files are compared with the latest commit and a message says that earlier commits were not reviewed.
- If git cannot compute the changes, the turn is blocked; a second failure in a row ends it with the not-validated warning.
- Native cap: Claude Code lets a Stop hook block at most 8 consecutive times (`CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`). After that the work can close with failing checks.
- Time limit: Cimosa sets no limit of its own on lint, typecheck, architecture and test. The Stop hook `timeout` in `hooks/hooks.json` is 24 h, because omitting it would apply Claude Code's default of 600 s. A command that never ends (for example a test runner in watch mode) holds the turn until you interrupt it or the hook times out.
- Review exemption: when the checks run, they apply to the whole diff, the review only to its reviewable part. The list is fixed:
  - Exempt config: `.cimosa/config.json` and `.vscode/extensions.json` at the project root, `.editorconfig` and `.prettierignore` in any directory.
  - Exempt documents (any letter case): `.md`, `.markdown`, `.rst`, `.adoc`, `.pdf`, `.docx`, `.doc`, `.odt`, `.pptx` and `.xlsx` anywhere; `.txt` and raster images (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`) under a `docs/` or `doc/` directory; `LICENSE`, `NOTICE`, `CHANGELOG` and `README` with no extension or `.txt`.
  - Reviewed even with a document extension, because they steer agents, tests or builds: `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `GEMINI.md`, `SKILL.md` and `REVIEW.md`; anything under `skills/`, `agents/`, `commands/`, `prompts/`, `hooks/` or a directory whose name starts with a dot (`.claude/`, `.github/`, `.cursor/`, ...); files that match `testPaths`; `requirements*.txt` and similar build files; links and executable files.
  - Everything else is reviewed, including `.mdx`, `.html`, `.svg`, notebooks, `.gitignore`, `.vscode/settings.json` and `.prettierrc` (it can load plugins).
- Documents next to code: verdicts, running reviewers and failed rounds belong to the reviewable part. Writing a document does not ask for a new review of code that already passed, committed or not; any change to a reviewable file does. The reviewers still see the whole diff, except that a file with more than 2,000 changed lines is listed with its name and `+/-` counts instead of its hunks; they can read it in the working tree. If the changes cannot be listed, the review is required.
- Verdicts: recorded from the report a reviewer delivers with the `SubagentHandback` tool, or from its final message. A later message without a verdict line changes nothing, and a FAIL is never replaced by a PASS from the same agent: run a new one.
- Reviewers still running: when no verdict is FAIL and every missing reviewer is listed by Claude Code as a running subagent that started on the current reviewable changes, the turn can end with a warning that the work is NOT validated yet. Nothing is recorded, and the gate applies again at the next stop. In any other case a missing verdict blocks, until the release without progress described below.
- Release without progress: when a check command fails, the review round fails or verdicts are missing a second time in a row, in the same stop chain (`stop_hook_active`, no new prompt in between), with the same cause (same failing command, or same set of failing or missing reviewers) and an unchanged diff, the hook stops blocking and shows a warning (`systemMessage`) that the work is NOT validated, naming the cause. The first failure always blocks. A release never validates the diff, never advances baseSha and never touches verdicts: the next turn that changes code starts over and blocks again. A changed diff or a different cause blocks as before. The failing check runs once more before the release (no caching).
- Three failed review rounds: each reviewable change with a FAIL verdict counts as one round, and a validated diff resets the count. The third consecutive failed round blocks once, asking to rethink the approach; the next stop on that same whole diff passes without checks, warning or validation. Any other diff, even one that differs only in a document, goes through the normal gate, with the count back at zero.
- An interrupted turn does not trigger the Stop hook.

## Companion plugins

Cimosa installs no MCP server and no other plugin. When a new session starts it looks for four plugins and, if any is missing, asks Claude to tell you and to offer the installation, unless it is already available in the session:

- `ponytail`: minimal-change discipline.
- `context7`: documentation lookup. A configured MCP server with this name counts too.
- `playwright`: browser for `/cimosa:e2e-playwright`. A configured MCP server with this name counts too. The official plugin does not limit the browser to local addresses: only the skill asks Claude to stay on them.
- `modern-web-guidance`: modern web platform guidance for HTML, CSS and browser APIs, from the `googlechrome` marketplace.

The check reads the user, project and local settings, `~/.claude.json` and the project `.mcp.json`; plugins and connectors added in other ways, such as those of your claude.ai account, are not seen by the hook: Claude is told to skip the ones it already has. For GitHub, Claude can use the `gh` CLI with your own login.

MCP tools follow Claude Code's own permissions: Cimosa neither asks nor decides, at any level.

## Optional user setting

Claude Code has a user setting, `attribution`, for the text added to commits and pull requests. The plugin does not change it and prescribes no value: it only blocks commits whose message contains AI attribution.

## Accepted risks

- The main session can still write project files through the shell: only the file tools are denied to it, the rule covers the shell.
- The needle runs on Sonnet, which makes more mistakes than the main model on hard changes: the main session checks its report and the diff, and each correction costs a round. A thin brief makes it read the code again.
- Coordinator (R1-R7): `node -e`, scripts and unknown readers can still read code (R1). The coordinator no longer runs a test on the old code itself; the needle's test-first report and `reviewer-tests` limit this, and a weak test can pass (R2). A thin goal can make the needle read more (R3). In `lite` nobody verifies the needle's evidence (R4). With `claude --agent` the main thread is not restricted (R5). Each new needle reads the files again, on Sonnet (R6). The main session waits for each foreground agent without progress (R7). A trick hidden in a file over 2,000 changed lines is less visible to the reviewers, who see only its name and counts (R8).
- The needle cannot be turned off: a project where it works badly can only go back to an older version.
- Test files can be edited without confirmation; the test run and the review reduce the impact.
- Packages can be installed without confirmation: a new package is installed, and may run code, before the reviewers see the manifest change. An install that changes no file in the diff is never reviewed.
- Reading sensitive files through the shell is only blocked best effort; there is no sandbox.
- A content search over a whole directory can return lines of a sensitive file that git does not ignore: only searches aimed at these files are blocked. Keep them in `.gitignore`.
- The detection of destructive commands reads the text of the command: commands built from variables, aliases, script files or other obfuscation can bypass it.
- Known PowerShell forms that are not detected: `-EncodedCommand`, `Invoke-Expression`, `Start-Process`, script files, a nested shell without `-Command`, paths or commands held in variables or returned by an expression, `$(...)` inside double quotes, deletion through `ForEach-Object`, `Where-Object` or .NET methods, and sensitive files matched by a wildcard, piped into a reader or moved.
- The behavior of `ask` and `deny` hooks in `bypassPermissions` mode is not verified: do not use that mode with this plugin.
- A Stop hook does not run when you interrupt the turn.
- After 8 consecutive Stop blocks the work can close with failing checks.
- An agent can end the work after one unproductive retry: a repeated failure, or a review that it does not run when asked, on an unchanged diff is released with an explicit not-validated warning instead of blocking until the native cap.
- After three consecutive failed review rounds and one block asking to rethink, the work can close on that same diff without validation.
- Cimosa does not check MCP tools, including those that write or delete: only Claude Code's own permissions apply.
- The `gh` rules know the common destructive commands: aliases, extensions, `gh api --input` files and GraphQL queries read from a file are not inspected.
- The main agent can still steer reviewers through the task prompt. Mitigated: the diff is injected by a hook, the agents ignore verdict instructions, only the last exactly matching verdict line counts and verdicts are recorded by hooks under the diff hash given to the agent.
- Tampering with the plugin state through the shell with obfuscated paths is only denied best effort.
- When Claude stops to ask a free-form question after changing code, the Stop gate runs; approvals asked with the built-in question tool do not trigger it.
- After a failure caused by the environment (for example a database that is off), fixing the environment alone does not run the checks again: the work stays marked as not validated until a turn changes code.
- Files you edit by hand between two turns are not checked until a turn changes code.
- A check command that never ends holds the turn until you interrupt it or the 24 h hook timeout. Claude Code then cancels the hook and discards its output, so the work could close without validation.
- The plan preview is a summary to read faster, not a check: `research.md` is not in it, of `design.md` only the map is, and showing it before the approval is an instruction to the model.
- What a compaction keeps is up to the model that writes the summary: the hook only gives it instructions. Tried with manual compactions, not with automatic ones, which Claude Code documents as working the same way.
- Resuming a plan follows instructions in the skill, not a check: Claude can misjudge which step is done, or keep `Status: approved` on a plan that has changed.
- The "test first" rule is guidance only; the Stop run guarantees green tests at the end.
- The evidence in the final message can be forged; the hook runs the tests anyway.
- A project that already contains `.cimosa/config.json` with the `full` level is trusted: its commands run without a confirmation. Read that file before you work in a project you downloaded.
- A diff that changes only `.cimosa/config.json` is not reviewed, although its `commands` are what the Stop checks run: a weakened command is caught only by the confirmation on edits, which the shell bypasses.
- Documents are not reviewed. One that is read by an agent or a build without being on the reviewed list (for example a file imported by `CLAUDE.md`) changes their behavior unreviewed. `testPaths` is in the exempt config, so narrowing it can make a test document exempt.
- A turn can end while the reviewers are still running; until the next stop the work is not validated.
- `full` is heavy: three review subagents at every closing with changes (skipped when the diff is empty, already validated or has no reviewable change).
- An agent lowering the level: the skill cannot be invoked by the model and editing the config with the file tools asks for confirmation, but the shell bypasses it.
- Reviewers are recognized by the name that Claude Code reports. Whether another agent could take the name of a Cimosa reviewer depends on Claude Code and is not verified; in `full`, writing to `.claude/agents/` with the file tools asks for confirmation.
- git runs with the configuration of the project. Cimosa turns off the file monitor and external diff programs, and does not run git comparisons inside untracked nested repositories, but filters set in the configuration of the project itself or of its submodules still run.
- Tagging, normal pushes and `gh release create` are not blocked by the hooks: the confirmation in `/cimosa:release` is an instruction to the model, backed only by Claude Code's own permissions.
- `release.steps` and `release.publish` are guidance for the model, not enforced.
- Security audit results vary between runs; `quick` and scoped runs are partial coverage.
- Without an OS-enforced sandbox (always the case on native Windows) the audit is analysis-only: target code is never executed and leads stay `needs_validation`.
- The vendored validators (`validate-*.cjs`) are third-party code that runs when the audit calls them; they were read at vendoring time, re-read them on every sync.
- Without Node the security hooks block every call they cover; the other rules (Stop checks, review gate) are not active. On Claude Code older than 2.1.295 no rule is active.
- Hard links to sensitive files are not detected, and shell commands that read a sensitive file through a link are not either.
- Without `CLAUDE_PLUGIN_DATA` the review gate and the skip logic are disabled with a warning, and the Stop checks always run.

## Development

Run the hook tests from the repository root:

```
node --test tests/hooks
```

The tests are in three folders: `tests/hooks/unit` (in process, no spawn, no git), `integration` (real git or one real process) and `smoke` (real hook runs). The eval harness tests have the same folders and are not part of the normal tests (not in `commands.test` or CI); run them with `node --test eval/tests`.

## Releasing Cimosa

Run `/cimosa:release` in this repository. The whole procedure is in the `release` section of [.cimosa/config.json](../.cimosa/config.json): tests, plugin validation, a smoke test in real Claude Code sessions (`node eval/smoke.js`, Windows only, uses your Claude login), version and changelog, then pull request, tests on the three systems, merge, tag and GitHub release.

## Evaluation

Setting `CIMOSA_EVAL_TELEMETRY` to a file path makes every hook decision (deny, ask, block, context) append one JSON line `{ts, script, hookEventName, decision, reason}` to that file; `reason` is truncated to 300 characters and write errors are ignored. With the variable unset the cost is a single check and hook output is unchanged. The `eval/` harness uses it; see [eval/README.md](../eval/README.md).
