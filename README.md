# Cimosa

Claude Code plugin with development rules, review gates and security hooks.

*Cimosa* is Italian for selvage: the finished edge that keeps a fabric from unraveling. The plugin does the same for AI-assisted changes:

- **Security hooks, always on**: block destructive shell commands, sensitive files and publish or deploy commands before they run.
- **End-of-work gate** (level `full`): the work closes only after lint, typecheck, architecture checks and tests pass, with the limits listed under Stop checks.
- **Independent review** (level `full`): an anti-cheat judge and two reviewers read the diff in a fresh context, and each must return a PASS.
- **Skills** for planning, test-first work, property testing, end-to-end tests, releases and security audits.

The hooks are guardrails, not a sandbox: read [Accepted risks](#accepted-risks) before relying on them. Developed and tested on Windows 11; macOS and Linux have not been tested.

## Prerequisites

- Node.js: the enforcement hooks run on Node. Without it the plugin checks nothing, and shell, file and GitHub MCP calls are blocked (see Levels). Tested with v26.13.1; no minimum version has been established.
- git: needed for diff tracking and the review gate. Outside a git repository the Stop checks always run in `full` and the review gate is off.
- Recommended: the `ponytail` plugin for minimal-change discipline. It is not a hard dependency; a warning appears at session start when it is not enabled.
- Recommended: the official LSP plugins from `claude-plugins-official` for code navigation (`typescript-lsp`, `pyright-lsp`, `rust-analyzer-lsp`, `gopls-lsp`, ...).

## Installation

```
claude plugin marketplace add AndreaPerna/cimosa
claude plugin install cimosa@cimosa
```

From a local clone, pass its path to `marketplace add` instead.

Or interactively in Claude Code: `/plugin`.

## Levels and `/cimosa:level`

- `lite` (default when the config is missing or invalid): guidance plus the security blocks, which are always on.
- `full`: also formatter after edits, lint, typecheck, architecture and test checks at the end of every turn that changed code, confirmation before the file tools edit `.cimosa/config.json`, `.claude/settings*.json` or the plugin directory, and mandatory review (anti-cheat judge plus two reviewers), except when only documents or exempt config files changed (see Stop checks).

Change the level with `/cimosa:level lite` or `/cimosa:level full`. In `full` the edit of `.cimosa/config.json` asks for your confirmation. Only you can run the command. Hooks read the level on every call, so a change applies immediately; only the session start message is updated at the next session.

Security blocks, active at both levels. When one of these hooks cannot run (Node missing, unreadable input, script error, timeout) the call is blocked (`onFailure: "block"`, needs Claude Code 2.1.295 or later; older versions let the call through when the hook cannot start or times out):

- Shell commands (`Bash` and `PowerShell` tools): recursive deletion of a root, home or working directory; `git push` with force or deleting a remote branch, `git reset --hard`, forced `git clean`, forced branch deletion; publish, deploy and production migration commands; reading sensitive files with common commands. For PowerShell this includes cmdlet aliases and abbreviated parameters, `Get-ChildItem ... | Remove-Item`, `Select-String`, `Copy-Item`, `[IO.File]` reads, the call operator, here-strings and `-Command` of a nested shell.
- Sensitive files through the file tools: `.env` and `.env.*` (except names ending in `.example` or `.sample`), `*.pem`, `*.key`, `id_rsa*`, `credentials*` and anything under `.git`, also when reached through a symbolic link or a junction.
- Commits whose message contains `Co-Authored-By` or AI attribution.
- Destructive calls to the plugin's GitHub MCP server (see MCP servers).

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
  "release": {
    "checks": ["npm run e2e"],
    "steps": ["Bump the version in package.json", "Add a CHANGELOG.md entry from the commits since the last tag"]
  }
}
```

- `{file}` in `format` is replaced with the edited path. A missing command disables its rule with a warning.
- `release` (optional, read only by `/cimosa:release`): `checks` are extra commands run after the standard ones, `steps` are the release edits to apply. Hooks ignore it.
- `testPaths` marks the test files: in `full` a change to one is always reviewed, even when it has a document extension. Cimosa does not ask before test files or dependency manifests are edited, or packages installed: only Claude Code's own permissions apply.
- Not configurable: sensitive files, destructive and publish/deploy commands.

## Skills and agents

Skills (`/cimosa:<name>`; those marked "user-only" cannot be invoked by the model):

- `cimosa-rules`: core development rules and what applies at each level.
- `plan-workflow`: research, plan, implement for non-trivial features, with a reviewed design doc.
- `test-first`: a reproducing test before the code, for bug fixes and behavior changes.
- `property-testing`: property-based tests with Hypothesis or fast-check.
- `e2e-playwright`: end-to-end browser tests with Playwright.
- `review`: the review gate, with the judge and the two reviewers.
- `level` (user-only): set the level.
- `release` (user-only): prepare a release commit.
- `security-audit` (user-only): vulnerability review of a codebase.

Agents, all read-only:

- `anti-cheat-judge`: reads only the diff and looks for test gaming and special-casing.
- `reviewer-correctness`: correctness and security of the diff.
- `reviewer-tests`: test quality and coverage of the changed behavior.
- `design-reviewer`: reviews a design doc and plan before implementation; not part of the Stop gate.

## Release and security audit

Both commands are user-only: the model cannot invoke them.

- `/cimosa:release`: preflight, checks (`commands` plus `release.checks`), dependency audit with tools already installed, an optional security audit (it always asks), the `release.steps` edits and one release commit. It never tags, pushes or publishes: it prints the commands for you to run.
- `/cimosa:security-audit [quick|standard|deep]`: Cloudflare's security-audit skill, vendored from `cloudflare/security-audit-skill` (MIT). Optional profile argument (`quick|standard|deep`), otherwise the upstream planning rules apply; the report is written outside the repository. Origin, pinned commit and local edits are in `skills/security-audit/UPSTREAM.md`.

## Stop checks

At the end of a turn that changed code, in `full`, the Stop hook runs lint, typecheck, architecture and test, requires the final message to show the test command and its output, then requires a PASS from the judge and the two reviewers on the reviewable part of the current diff.

- Turns without changes: a question, or a turn that writes only documents (the exempt documents below), runs no checks and no review. The code is compared with its state when you sent the prompt; everything except those documents counts, `.cimosa/config.json` included, and committing earlier work is not a change. If earlier changes are still not validated the turn ends with a one-line warning, and the next turn that changes code checks all of them. An interrupted turn, or one that ends while a subagent is running, stays open: its changes count in the next turn.
- Native cap: Claude Code lets a Stop hook block at most 8 consecutive times (`CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`). After that the work can close with failing checks.
- Time limit: Cimosa sets no limit of its own on lint, typecheck, architecture and test. The Stop hook `timeout` in `hooks/hooks.json` is 24 h, because omitting it would apply Claude Code's default of 600 s. A command that never ends (for example a test runner in watch mode) holds the turn until you interrupt it or the hook times out.
- Review exemption: when the checks run, they and the test evidence apply to the whole diff, the review only to its reviewable part. The list is fixed:
  - Exempt config: `.cimosa/config.json` and `.vscode/extensions.json` at the project root, `.editorconfig` and `.prettierignore` in any directory.
  - Exempt documents (any letter case): `.md`, `.markdown`, `.rst`, `.adoc`, `.pdf`, `.docx`, `.doc`, `.odt`, `.pptx` and `.xlsx` anywhere; `.txt` and raster images (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`) under a `docs/` or `doc/` directory; `LICENSE`, `NOTICE`, `CHANGELOG` and `README` with no extension or `.txt`.
  - Reviewed even with a document extension, because they steer agents, tests or builds: `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `GEMINI.md`, `SKILL.md` and `REVIEW.md`; anything under `skills/`, `agents/`, `commands/`, `prompts/`, `hooks/` or a directory whose name starts with a dot (`.claude/`, `.github/`, `.cursor/`, ...); files that match `testPaths`; `requirements*.txt` and similar build files; links and executable files.
  - Everything else is reviewed, including `.mdx`, `.html`, `.svg`, notebooks, `.gitignore`, `.vscode/settings.json` and `.prettierrc` (it can load plugins).
- Documents next to code: verdicts, running reviewers and failed rounds belong to the reviewable part. Writing a document does not ask for a new review of code that already passed, committed or not; any change to a reviewable file does. The reviewers still see the whole diff. If the changes cannot be listed, the review is required.
- Verdicts: recorded from the report a reviewer delivers with the `SubagentHandback` tool, or from its final message. A later message without a verdict line changes nothing, and a FAIL is never replaced by a PASS from the same agent: run a new one.
- Reviewers still running: when no verdict is FAIL and every missing reviewer is listed by Claude Code as a running subagent that started on the current reviewable changes, the turn can end with a warning that the work is NOT validated yet. Nothing is recorded, and the gate applies again at the next stop. In any other case a missing verdict blocks.
- Release without progress: when a check command or the review round fails a second time in a row, in the same stop chain (`stop_hook_active`, no new prompt in between), with the same cause (same failing command, or same set of failing reviewers) and an unchanged diff, the hook stops blocking and shows a warning (`systemMessage`) that the work is NOT validated, naming the cause. The first failure always blocks. A release never validates the diff, never advances baseSha and never touches verdicts: the next turn that changes code starts over and blocks again. A changed diff or a different cause blocks as before, and so do missing verdicts and the missing test evidence. The failing check runs once more before the release (no caching).
- Three failed review rounds: each reviewable change with a FAIL verdict counts as one round, and a validated diff resets the count. The third consecutive failed round blocks once, asking to rethink the approach; the next stop on that same whole diff passes without checks, warning or validation. Any other diff, even one that differs only in a document, goes through the normal gate, with the count back at zero.
- An interrupted turn does not trigger the Stop hook.

## MCP servers

Installing the plugin adds three MCP servers, started in every project: `github`, `context7` and `playwright`. Disable any of them with `/mcp`.

- `github`: remote `https://api.githubcopilot.com/mcp/`. The token comes from the `GITHUB_PERSONAL_ACCESS_TOKEN` environment variable and is never stored in the repository; when it is unset the server fails to connect and the others are unaffected. `${VAR}` expansion in `.mcp.json` headers is confirmed on Windows. The header `X-MCP-Exclude-Tools: delete_file,delete_repository` hides the two delete tools, and a hook also denies any `delete_*` tool, any tool with `force` in its name, any input with `force: true`, and commit messages with AI attribution. Merges and normal writes are allowed.
- `context7` and `playwright` are started with `npx`, without a pinned version.
- `context7`: documentation lookup.
- `playwright`: `--isolated` and `--allowed-origins` limited to localhost and 127.0.0.1 on any port. Playwright documents this list as not being a security boundary.
- Any other MCP tool (claude.ai connectors, the desktop app, other plugins) follows Claude Code's own permissions: Cimosa neither asks nor decides, at any level.

## Optional user setting

Claude Code has a user setting, `attribution`, for the text added to commits and pull requests. The plugin does not change it and prescribes no value: it only blocks commits whose message contains AI attribution.

## Accepted risks

- Test files can be edited without confirmation; the test run and the review reduce the impact.
- Packages can be installed without confirmation: a new package is installed, and may run code, before the reviewers see the manifest change. An install that changes no file in the diff is never reviewed.
- Reading sensitive files through the shell is only blocked best effort; there is no sandbox.
- The detection of destructive commands is regex based and conservative: obfuscated commands can bypass it.
- Known PowerShell forms that are not detected: `-EncodedCommand`, `Invoke-Expression`, `Start-Process`, script files, a nested shell without `-Command`, paths or commands held in variables or returned by an expression, `$(...)` inside double quotes, deletion through `ForEach-Object`, `Where-Object` or .NET methods, and sensitive files matched by a wildcard, piped into a reader or moved.
- The behavior of `ask` and `deny` hooks in `bypassPermissions` mode is not verified: do not use that mode with this plugin.
- A Stop hook does not run when you interrupt the turn.
- After 8 consecutive Stop blocks the work can close with failing checks.
- An agent can end the work after one unproductive retry: a repeated failure on an unchanged diff is released with an explicit not-validated warning instead of blocking until the native cap.
- After three consecutive failed review rounds and one block asking to rethink, the work can close on that same diff without validation.
- Cimosa does not check MCP tools of other servers, including those that write or delete: only Claude Code's own permissions apply.
- Delete-branch and force-push tools of the GitHub server are not verified by name: they are blocked by regex on `delete_*`, `force` in the name and `force: true`.
- The main agent can still steer reviewers through the task prompt. Mitigated: the diff is injected by a hook, the agents ignore verdict instructions, only the last exactly matching verdict line counts and verdicts are recorded by hooks under the diff hash given to the agent.
- Tampering with the plugin state through the shell with obfuscated paths is only denied best effort.
- When Claude stops to ask a free-form question after changing code, the Stop gate runs; approvals asked with the built-in question tool do not trigger it.
- After a failure caused by the environment (for example a database that is off), fixing the environment alone does not run the checks again: the work stays marked as not validated until a turn changes code.
- Files you edit by hand between two turns are not checked until a turn changes code.
- A check command that never ends holds the turn until you interrupt it or the 24 h hook timeout. Claude Code then cancels the hook and discards its output, so the work could close without validation.
- The "test first" rule is guidance only; the Stop run guarantees green tests at the end.
- The evidence in the final message can be forged; the hook runs the tests anyway.
- A diff that changes only `.cimosa/config.json` is not reviewed, although its `commands` are what the Stop checks run: a weakened command is caught only by the confirmation on edits, which the shell bypasses.
- Documents are not reviewed. One that is read by an agent or a build without being on the reviewed list (for example a file imported by `CLAUDE.md`) changes their behavior unreviewed. `testPaths` is in the exempt config, so narrowing it can make a test document exempt.
- A turn can end while the reviewers are still running; until the next stop the work is not validated.
- `full` is heavy: three review subagents at every closing with changes (skipped when the diff is empty, already validated or has no reviewable change).
- An agent lowering the level: the skill cannot be invoked by the model and editing the config asks for confirmation in `full`.
- Tagging and pushing are not blocked by the hooks; `/cimosa:release` never does them, but you can.
- `release.steps` are guidance for the model, not enforced.
- Security audit results vary between runs; `quick` and scoped runs are partial coverage.
- Without an OS-enforced sandbox (always the case on native Windows) the audit is analysis-only: target code is never executed and leads stay `needs_validation`.
- The vendored validators (`validate-*.cjs`) are third-party code that runs when the audit calls them; they were read at vendoring time, re-read them on every sync.
- Without Node the security hooks block every call they cover; the other rules (Stop checks, review gate) are not active. On Claude Code older than 2.1.295 no rule is active.
- Hard links to sensitive files are not detected, and shell commands that read a sensitive file through a link are not either.
- GitHub tool names may change: the header exclusion and the regex are both kept.
- Without `CLAUDE_PLUGIN_DATA` the review gate and the skip logic are disabled with a warning, and the Stop checks always run.

## Development

Run the hook tests from the repository root:

```
node --test tests/hooks
```

## Evaluation

Setting `CIMOSA_EVAL_TELEMETRY` to a file path makes every hook decision (deny, ask, block, context) append one JSON line `{ts, script, hookEventName, decision, reason}` to that file; `reason` is truncated to 300 characters and write errors are ignored. With the variable unset the cost is a single check and hook output is unchanged. The `eval/` harness uses it; see `eval/README.md`.

## License

[MIT](LICENSE). `skills/security-audit/` is vendored from Cloudflare under its own [MIT license](skills/security-audit/LICENSE).
