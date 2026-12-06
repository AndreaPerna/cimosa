# string

Claude Code plugin with development rules, review gates and security hooks.

## Prerequisites

- Node.js: the enforcement hooks run on Node. Without it no security rule is active.
- Recommended: the `ponytail` plugin for minimal-change discipline. It is not a hard dependency; a warning appears at session start when it is not enabled.
- Recommended: the official LSP plugins from `claude-plugins-official` for code navigation (`typescript-lsp`, `pyright-lsp`, `rust-analyzer-lsp`, `gopls-lsp`, ...).

## Installation (local marketplace)

```
claude plugin marketplace add D:\work\String
claude plugin install string@string-local
```

Or interactively in Claude Code: `/plugin`.

## Levels and `/string:level`

- `lite` (default when the config is missing or invalid): guidance plus the security blocks, which are always on.
- `full`: also formatter after edits, lint, typecheck, architecture and test checks at the end of the work, dependency and test-file confirmations, MCP allowlist confirmation, and mandatory review (anti-cheat judge plus two reviewers).

Change the level with `/string:level lite` or `/string:level full`. In `full` the edit of `.string/config.json` asks for your confirmation. Only you can run the command.

## Configuration

`.string/config.json` in the project root:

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
- `release` (optional, read only by `/string:release`): `checks` are extra commands run after the standard ones, `steps` are the release edits to apply. Hooks ignore it.
- Editing a file that matches `testPaths` asks for confirmation in `full`.
- Not configurable: sensitive files, dependency manifests, destructive and publish/deploy commands, the MCP allowlist.

## Release and security audit

Both commands are user-only: the model cannot invoke them.

- `/string:release`: preflight, checks (`commands` plus `release.checks`), dependency audit with tools already installed, an optional security audit (it always asks), the `release.steps` edits and one release commit. It never tags, pushes or publishes: it prints the commands for you to run.
- `/string:security-audit [quick|standard|deep]`: Cloudflare's security-audit skill, vendored from `cloudflare/security-audit-skill` (MIT). Optional profile argument (`quick|standard|deep`), otherwise the upstream planning rules apply; the report is written outside the repository. Origin, pinned commit and local edits are in `skills/security-audit/UPSTREAM.md`.

## Stop checks

At the end of the work, in `full`, the Stop hook runs lint, typecheck, architecture and test, requires the final message to show the test command and its output, then requires a PASS from the judge and the two reviewers on the current diff.

- Native cap: Claude Code lets a Stop hook block at most 8 consecutive times (`CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`). After that the work can close with failing checks.
- Time budget: lint, typecheck, architecture and test share one deadline of about 540 s (the hook timeout is 600 s). Suites slower than that can never pass: the hook kills the process tree and blocks with "timeout".
- Release without progress: when a check command or the review round fails a second time in a row, in the same stop chain (`stop_hook_active`, no new prompt in between), with the same cause (same failing command, or same set of failing reviewers) and an unchanged diff, the hook stops blocking and shows a warning (`systemMessage`) that the work is NOT validated, naming the cause. The first failure always blocks. A release never validates the diff, never advances baseSha and never touches verdicts: the next prompt starts over and blocks again. A changed diff or a different cause blocks as before, and so do missing verdicts and the missing test evidence. The failing check runs once more before the release (no caching).
- An interrupted turn does not trigger the Stop hook.

## MCP servers

Installing the plugin adds three MCP servers, started in every project: `github`, `context7` and `playwright`. Disable any of them with `/mcp`.

- `github`: remote `https://api.githubcopilot.com/mcp/`. The token comes from the `GITHUB_PERSONAL_ACCESS_TOKEN` environment variable and is never stored in the repository; when it is unset the server fails to connect and the others are unaffected. `${VAR}` expansion in `.mcp.json` headers is confirmed on Windows. The header `X-MCP-Exclude-Tools: delete_file,delete_repository` hides the two delete tools, and a hook also denies any `delete_*` tool, any tool with `force` in its name, any input with `force: true`, and commit messages with AI attribution. Merges and normal writes are allowed.
- `context7`: documentation lookup.
- `playwright`: `--isolated` and `--allowed-origins` limited to localhost and 127.0.0.1 on any port. Playwright documents this list as not being a security boundary.
- Ask on any other MCP tool (level `full`): every tool whose server is not `github`, `context7` or `playwright` of this plugin asks for confirmation. That includes claude.ai connectors (Gmail, Drive, ...) and the MCP tools of other plugins. Nothing is asked at `lite`.

## Optional user setting

Claude Code has a user setting, `attribution`, for the text added to commits and pull requests. The plugin does not change it and prescribes no value: it only blocks commits whose message contains AI attribution.

## Accepted risks

- Edits to test files through the shell bypass the test-file confirmation; the test run and the review reduce the impact.
- Reading sensitive files through the shell is only blocked best effort; there is no sandbox.
- The detection of destructive commands is regex based and conservative: obfuscated commands can bypass it.
- The behavior of `ask` and `deny` hooks in `bypassPermissions` mode is not verified: do not use that mode with this plugin.
- A Stop hook does not run when you interrupt the turn.
- After 8 consecutive Stop blocks the work can close with failing checks.
- An agent can end the work after one unproductive retry: a repeated failure on an unchanged diff is released with an explicit not-validated warning instead of blocking until the native cap.
- Delete-branch and force-push tools of the GitHub server are not verified by name: they are blocked by regex on `delete_*`, `force` in the name and `force: true`.
- The main agent can still steer reviewers through the task prompt. Mitigated: the diff is injected by a hook, the agents ignore verdict instructions, only the last exactly matching verdict line counts and verdicts are recorded by hooks under the diff hash given to the agent.
- Tampering with the plugin state through the shell with obfuscated paths is only denied best effort.
- Free-form questions in the middle of the work trigger the Stop gate; approvals asked with the built-in question tool do not.
- Suites slower than the Stop deadline can never pass.
- The "test first" rule is guidance only; the Stop run guarantees green tests at the end.
- The evidence in the final message can be forged; the hook runs the tests anyway.
- `full` is heavy: three review subagents at every closing with changes (skipped when the diff is empty or already validated).
- An agent lowering the level: the skill cannot be invoked by the model and editing the config asks for confirmation in `full`.
- Tagging and pushing are not blocked by the hooks; `/string:release` never does them, but you can.
- `release.steps` are guidance for the model, not enforced.
- Security audit results vary between runs; `quick` and scoped runs are partial coverage.
- Without an OS-enforced sandbox (always the case on native Windows) the audit is analysis-only: target code is never executed and leads stay `needs_validation`.
- The vendored validators (`validate-*.cjs`) are third-party code that runs when the audit calls them; they were read at vendoring time, re-read them on every sync.
- Without Node no rule is active.
- GitHub tool names may change: the header exclusion and the regex are both kept.
- Without `CLAUDE_PLUGIN_DATA` the review gate and the skip logic are disabled with a warning, and the Stop checks always run.

## Evaluation

Setting `STRING_EVAL_TELEMETRY` to a file path makes every hook decision (deny, ask, block, context) append one JSON line `{ts, script, hookEventName, decision, reason}` to that file; `reason` is truncated to 300 characters and write errors are ignored. With the variable unset the cost is a single check and hook output is unchanged. The `eval/` harness uses it; see `eval/README.md`.
