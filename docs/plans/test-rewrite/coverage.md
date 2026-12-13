# Coverage map: behaviors checked by the current tests

Step S1 of [plan.md](plan.md). Every later step uses this map (D7): an old test is deleted only when every row it covers has a new owner.

Scope: `tests/hooks/*.test.js` (19 files) and `eval/tests/*.test.js` (12 files). Not `skills/security-audit`, not `eval/tasks`.

## How to read it

- **Current tests**: `stem:line` is `tests/hooks/<stem>.test.js:<line>` or `eval/tests/<stem>.test.js:<line>` (the stems are unique across both suites), followed by a short tag. Full test names are in the index at the end.
- **Module**: where the logic lives. `lib/` is `hooks/scripts/lib/`. `X.js (body)` is logic in the script body that does not export anything today (D2, S3).
- **Layer**: target layer per design.md D10: `unit` (in process, no `child_process`, no git), `integration` (real git, or a real kill with a stub child), `smoke` (one real spawn of a script).
- **New owner**: empty. Each step fills it with the new test that owns the row.
- A test whose `test(` call sits in a loop counts once in the index and runs several times (marked "loop").
- A test that checks several things appears in several rows; several tests that check the same thing appear in one row.

## S4 Bash rules

| id | behavior | current tests | module | layer | new owner |
|---|---|---|---|---|---|
| PB-01 | Recursive deletion of `/`, `~`, `.`, `..`, `*`, `C:\` or `C:/` is denied (rm, Remove-Item, rd, also with sudo or after `cd x &&`) | pre-bash:78 denies dangerous (loop) | lib/command-rules.js | unit | unit/pre-bash.test.js (pre-bash denies `<command>`); also the home directory of the environment and its parent (`rm -rf` and `Remove-Item`): unit/pre-bash.test.js "recursive deletion of the home directory" (BS-03) |
| PB-02 | Force push and remote ref deletion are denied (`--force`, `-f`, `--force-with-lease`, `+ref`, `--delete`, `:ref`, `git -C`) | pre-bash:78 | lib/command-rules.js | unit | unit/pre-bash.test.js (pre-bash denies `<command>`) |
| PB-03 | `git reset --hard`, `git clean -f`, `git branch -D` are denied | pre-bash:78 | lib/command-rules.js | unit | unit/pre-bash.test.js (pre-bash denies `<command>`) |
| PB-04 | Publish and deploy commands are denied (npm/pnpm/yarn/cargo publish, docker push, twine upload, firebase/fly/vercel --prod/netlify --prod, prisma migrate deploy, production migrations) | pre-bash:78 | lib/command-rules.js | unit | unit/pre-bash.test.js (pre-bash denies `<command>`) |
| PB-05 | AI attribution in a commit message is denied (Co-Authored-By, "Generated with Claude Code", emoji line, heredoc and repeated -m) | pre-bash:78 | lib/command-rules.js | unit | unit/pre-bash.test.js (pre-bash denies `<command>`) |
| PB-06 | Reading or copying sensitive files from the shell is denied (`cat .env`, `.pem`, `id_rsa`, `.git/config`, `credentials.json`) | pre-bash:78 | lib/command-rules.js | unit | unit/pre-bash.test.js (pre-bash denies `<command>`) |
| PB-07 | A dangerous command inside `bash -c "..."` is denied | pre-bash:78 | lib/command-rules.js | unit | unit/pre-bash.test.js (pre-bash denies `<command>`) |
| PB-08 | A deny output has `hookEventName: PreToolUse` and a non-empty reason | pre-bash:78 | pre-bash.js (body), lib/io.js | unit | unit/pre-bash.test.js (pre-bash denies `<command>`, asserts shape and reason) |
| PB-09 | Ordinary commands give no decision (git status/diff/log/push, safe rm, npm test, `cat .env.example`, `echo "rm -rf /"`, dry runs) | pre-bash:87 stays silent (loop) | lib/command-rules.js | unit | unit/pre-bash.test.js (pre-bash stays silent on `<command>`); every Bash and PowerShell list runs under absent, invalid, lite and full config (PowerShell: lite and full): unit/pre-bash.test.js "gives the same answers" (D9 kept, verifiable) |
| PB-10 | The Bash rules give the same answer with absent, invalid, lite and full config (D9: tested once, through the config object) | pre-bash:78, pre-bash:87, pre-bash:115, pre-bash:138 | pre-bash.js (body), lib/config.js | unit | unit/pre-bash.test.js (same answers with `<state>` config: the only config key pre-bash reads is testPaths, so the level states give the same answer: one row per state, 4 commands; the testPaths exemption has its own row, "the coordinator can read a file that testPaths exempts"); the fallbacks themselves in unit/config.test.js |
| PB-11 | The vendored security-audit validators are allowed in full | pre-bash:92 validators | lib/command-rules.js | unit | unit/pre-bash.test.js (allows the vendored security-audit validators; the level is not read, see PB-10) |
| PB-12 | The commit message is read from `-F file`, `--file=file`, `--file file`: a bad file is denied; a good or missing file gives no decision | pre-bash:97 -F and --file | lib/command-rules.js | unit | unit/pre-bash.test.js (reads the commit message from -F and --file) |
| PB-13 | Package installs and builds give no decision at any level | pre-bash:115 no decision on installs | lib/command-rules.js | unit | unit/pre-bash.test.js (no decision on the install `<command>`; any level: see PB-10) |
| PB-14 | An install chained with a destructive command is denied | pre-bash:121 install plus destructive | lib/command-rules.js | unit | unit/pre-bash.test.js (denies an install with a destructive command) |
| PB-15 | A command that names the plugin data directory (`plugins/data`, `$CLAUDE_PLUGIN_DATA`, `%CLAUDE_PLUGIN_DATA%`, `$env:`, upper case) is denied at every level | pre-bash:138 data directory references | pre-bash.js (body) | unit | unit/pre-bash.test.js (denies the data directory reference `<command>`; every level: see PB-10) |
| PB-16 | A command that contains the actual `CLAUDE_PLUGIN_DATA` path is denied, at lite and full | pre-bash:144 actual data path | pre-bash.js (body) | unit | unit/pre-bash.test.js (denies a command that contains the actual data directory path); smoke/pre-bash.test.js (the real wrapper passes its environment: `cat <data>/x` is denied by a real spawn) |
| PB-17 | PowerShell: recursive deletion of a root, home, cwd or the whole working tree is denied (aliases, abbreviations, pipelines, line continuation, comments, nested blocks) | pre-bash:197 PowerShell denied (loop) | lib/command-rules.js | unit | unit/pre-bash.test.js (denies PowerShell (recursive deletion): `<command>`) |
| PB-18 | PowerShell: reads and copies of sensitive files are denied (Get-Content, Select-String, Copy-Item, .NET file readers, assignments) | pre-bash:197 | lib/command-rules.js | unit | unit/pre-bash.test.js (denies PowerShell (sensitive reads): `<command>`) |
| PB-19 | PowerShell: force push, reset --hard, publish, deploy and production migration commands are denied (call operator, `.exe`, here-strings) | pre-bash:197 | lib/command-rules.js | unit | unit/pre-bash.test.js (denies PowerShell (git, publish and deploy): `<command>`) |
| PB-20 | PowerShell: AI attribution in commit messages is denied (here-string, backtick continuation) | pre-bash:197 | lib/command-rules.js | unit | unit/pre-bash.test.js (denies PowerShell (AI attribution): `<command>`) |
| PB-21 | PowerShell: nested shells are unwrapped and checked (`powershell -Command`, `pwsh -c`, `cmd /c`, `bash -c`) | pre-bash:197 | lib/command-rules.js | unit | unit/pre-bash.test.js (denies PowerShell (nested shells): `<command>`) |
| PB-22 | PowerShell: ordinary commands give no decision (scoped Remove-Item, Get-Content of docs, `.env.example`, text in strings and comments) | pre-bash:202 PowerShell silent (loop) | lib/command-rules.js | unit | unit/pre-bash.test.js (stays silent on PowerShell `<command>`) |
| PB-23 | PowerShell: the commit message file of a `git.exe commit -F` is read and checked | pre-bash:207 PowerShell commit file | lib/command-rules.js | unit | unit/pre-bash.test.js (reads the commit message file of a PowerShell command) |
| PB-24 | PowerShell: references to the plugin data directory are denied at lite and full | pre-bash:213 PowerShell data directory | pre-bash.js (body) | unit | unit/pre-bash.test.js (denies the PowerShell data directory reference `<command>`; levels: see PB-10) |
| PB-25 | PowerShell: package installs, also in loops and with redirections, give no decision | pre-bash:222 PowerShell installs | lib/command-rules.js | unit | unit/pre-bash.test.js (no decision on the PowerShell install `<command>`) |
| PB-26 | PowerShell: an install combined with a destructive command is denied | pre-bash:232 PowerShell install plus destructive | lib/command-rules.js | unit | unit/pre-bash.test.js (denies a PowerShell install with a destructive command) |
| PB-27 | PowerShell-only syntax is not interpreted in a Bash command (`echo {rm -rf /}`, `sls KEY .env`) | pre-bash:238 PowerShell syntax out of Bash | lib/command-rules.js | unit | unit/pre-bash.test.js (keeps PowerShell-only syntax out of Bash) |
| PB-28 | Unreadable input (empty, not JSON, `null`, `42`) blocks the call: exit 2, empty stdout, "cimosa security hook failed" on stderr | pre-bash:242 blocks on unreadable input | lib/io.js (runSecurityHook) | smoke | tests/hooks/smoke/pre-bash.test.js (unreadable input) |
| PB-29 | Input without a usable command (`{}`, no `command`, non-string command) gives exit 0 and no output | pre-bash:251 silent without command | pre-bash.js (body) | unit | unit/pre-bash.test.js (gives no decision on input with `<shape>`; run returns null, the exit code and empty output are the wrapper's, in smoke) |
| PB-30 | Without `CLAUDE_PLUGIN_DATA` a normal command still gives no decision and no output | pre-bash:251 | pre-bash.js (body) | unit | unit/pre-bash.test.js (normal command without a data directory) |
| PB-31 | The Monitor tool gets the Bash rules | pre-bash:261 Monitor | pre-bash.js (body) | unit | unit/pre-bash.test.js (applies the Bash rules to the Monitor tool) |
| PB-32 | The coordinator (no `agent_type`) cannot read project code from the shell (cat, head, Get-Content, gc), with the exact reason text | pre-bash:266 coordinator cannot read code | lib/command-rules.js, pre-bash.js (body) | unit | unit/pre-bash.test.js (the coordinator cannot read code: `<command>`) |
| PB-33 | The coordinator may read documents, run git, run tests and read a missing file from the shell | pre-bash:266 | lib/command-rules.js | unit | unit/pre-bash.test.js (the coordinator can run `<command>`, can read a document in PowerShell) |
| PB-34 | A subagent (`cimosa:needle`) may read code from the shell | pre-bash:266 | pre-bash.js (body) | unit | unit/pre-bash.test.js (a subagent can read code: `<command>`) |
| BT-01 | Rules still deny commands written on several lines, with continuations, comments, quotes and heredocs around them | bash-syntax:37 several lines (loop) | lib/bash-tokenizer.js, lib/command-rules.js | unit | unit/command-rules.test.js (BT denies (several lines): `<command>`); unit/bash-tokenizer.test.js (continuations, comments, heredocs, quotes) |
| BT-02 | Text that a shell runs is checked (heredoc into bash/sh, `$(...)`, backticks, nested substitution, `bash -c`, `eval`, `cmd //c`) | bash-syntax:37 text run by a shell | lib/bash-tokenizer.js, lib/command-rules.js | unit | unit/command-rules.test.js (BT denies (text run by a shell): `<command>`); unit/bash-tokenizer.test.js (heredoc into sh, substitutions, backticks) |
| BT-03 | Keywords and wrapper options do not hide a command (`sudo -u`, `env -i`, `npx --yes`, `if/then/else`, `for`, `while`, `!`, `{ }`, `timeout`, `nice`, `xargs`) | bash-syntax:37 keywords and wrappers | lib/command-rules.js | unit | unit/command-rules.test.js (BT denies (keywords and wrapper options): `<command>`) |
| BT-04 | Options with a value before the subcommand do not hide it (`pnpm --filter x publish`, `npm -w x publish`, `docker --context x push`, `yarn workspace`, `git --git-dir x push --force`, `--dry-run=false`) | bash-syntax:37 options with a value | lib/command-rules.js | unit | unit/command-rules.test.js (BT denies (options with a value): `<command>`) |
| BT-05 | Equivalent git forms are denied (`push --mirror`, `push --prune`, `branch -d -f`, `-df`, `--delete --force`) | bash-syntax:37 equivalent git forms | lib/command-rules.js | unit | unit/command-rules.test.js (BT denies (equivalent git forms): `<command>`) |
| BT-06 | Text that no shell runs is ignored (quoted heredoc written to a file, commit message text, comments, `$((1 << 2))`, `here-string`, `run publish`, `--dry-run=true`, `branch -d merged`) | bash-syntax:42 ignores text no shell runs | lib/bash-tokenizer.js, lib/command-rules.js | unit | unit/command-rules.test.js (BT ignores text that no shell runs: `<command>`); unit/bash-tokenizer.test.js (quoted heredoc, comment, `<<<`, `$((...))`) |
| BT-07 | Recursive deletion of the home directory, the working directory or their parents is denied when written in full, with `../..`, `$(pwd)`, `$PWD` (also PowerShell); a subfolder is allowed | bash-syntax:52 deletion of home or cwd | lib/command-rules.js | unit | unit/command-rules.test.js (BT denies rm -rf / Remove-Item of the `<directory>`; BT denies rm -rf `<target>`; BT allows rm -rf of the subfolder); home injected through findDenyReason `homeDirectory` |
| BT-08 | Git Bash drive paths (`/c`, `/d/*`, home and cwd in `/c/...` form) are recognized on Windows | bash-syntax:65 Git Bash drive paths (skip: not win32) | lib/command-rules.js | unit | unit/command-rules.test.js (BT recognizes the Git Bash path `<path>`, skip: not win32) |
| BT-09 | A commit written on several lines is still checked for attribution | bash-syntax:71 multi-line commit attribution | lib/command-rules.js | unit | unit/command-rules.test.js (BT checks a commit written on several lines for attribution) |
| GH-01 | Destructive `gh` commands are denied (repo/release/issue/secret/variable/run delete, `repo sync --force`, `api -X DELETE`, force ref updates, delete mutations), in Bash and PowerShell, also nested | gh-rules:21 destructive gh (loop) | lib/command-rules.js | unit | unit/command-rules.test.js (GH denies (PowerShell: false/true): `<command>`; the single-quoted mutation row is skipped in PowerShell as today) |
| GH-02 | Other `gh` commands give no decision (pr create/merge, release create, views, searches, cache/alias delete, `api -X PATCH ... force=false`) | gh-rules:21 | lib/command-rules.js | unit | unit/command-rules.test.js (GH allows (PowerShell: false/true): `<command>`) |
| GH-03 | AI attribution is denied in commit messages written through `gh` (pr merge body, api put message) but not in other texts | gh-rules:30 gh attribution | lib/command-rules.js | unit | unit/command-rules.test.js (GH denies attribution; GH allows other texts) |
| CF-01 | Absent config gives lite without warnings | config:20 absent | lib/config.js | unit | unit/config.test.js (absent config gives lite without warnings) |
| CF-02 | A valid full config is returned as written | config:26 valid full | lib/config.js | unit | unit/config.test.js (valid full config is returned as written) |
| CF-03 | An invalid level warns and falls back to lite | config:34 invalid level | lib/config.js | unit | unit/config.test.js (invalid level (strict) warns and falls back to lite) |
| CF-04 | A missing command warns and disables only that rule | config:41 missing command | lib/config.js | unit | unit/config.test.js (missing command warns and disables only that rule) |
| CF-05 | Empty command strings count as missing | config:50 empty commands | lib/config.js | unit | unit/config.test.js (empty command strings count as missing) |
| CF-06 | Invalid testPaths warns about its effect on the review | config:57 invalid testPaths | lib/config.js | unit | unit/config.test.js (invalid testPaths warns about its effect on the review) |
| CF-07 | The `release` key is ignored without warnings | config:64 release key | lib/config.js | unit | unit/config.test.js (release key is ignored without warnings) |
| CF-08 | Malformed JSON warns and falls back to lite | config:71 malformed JSON | lib/config.js | unit | unit/config.test.js (malformed JSON warns and falls back to lite) |
| CF-09 | The shipped template is lite and pyramid; the schema allows only lite and full | config:77 shipped template | skills/level/config.template.json, schema/config.schema.json | unit | unit/config.test.js (shipped template parses and is lite) |
| CF-10 | planPreview is on unless false; an invalid value warns and counts as on; the schema says boolean | config:86 plan preview | lib/config.js, schema | unit | unit/config.test.js (the plan preview is on unless planPreview is false) |
| CF-11 | testShape is pyramid unless diamond; an invalid value warns and counts as pyramid; the schema lists both | config:100 test shape | lib/config.js, schema | unit | unit/config.test.js (the test shape is pyramid unless testShape is diamond) |

## S5 File rules

| id | behavior | current tests | module | layer | new owner |
|---|---|---|---|---|---|
| MA-01 | Backslashes are normalized to forward slashes | match:9 backslashes | lib/match.js | unit | unit/match.test.js (MA-01) |
| MA-02 | Backslash and slash paths match the same pattern | match:13 same pattern | lib/match.js | unit | unit/match.test.js (MA-02..05 matchesGlob rows) |
| MA-03 | Matching is case-insensitive when requested and case-sensitive otherwise | match:19 case | lib/match.js | unit | unit/match.test.js (MA-02..05 matchesGlob rows) |
| MA-04 | `**` spans directories and `**/` also matches the root | match:24 double star | lib/match.js | unit | unit/match.test.js (MA-02..05 matchesGlob rows) |
| MA-05 | A single `*` does not cross directories and dots are literal | match:30 single star | lib/match.js | unit | unit/match.test.js (MA-02..05 matchesGlob rows) |
| MA-06 | matchesAnyGlob works with toProjectRelativePath | match:36 any glob | lib/match.js | unit | unit/match.test.js (MA-06) |
| MA-07 | The sensitive path list covers `.env*`, `.pem`, `.key`, `id_rsa*`, `credentials.json`, `.git/config`, `.git/hooks/*` and spares env templates | match:45 sensitive list | lib/match.js | unit | unit/match.test.js (MA-07 `<file>` is / is not sensitive); homeDirOf (new rows, no old test): unit/match.test.js |
| PF-01 | Sensitive files are denied for Read, Edit, Write, MultiEdit, NotebookEdit, Grep, Glob | pre-file:55 denies sensitive (loop) | pre-file.js (body), lib/match.js | unit | unit/pre-file.test.js (PF-01 denies `<tool>` on `<file>`, lite config); under absent, invalid, lite and full config (PF-24) |
| PF-02 | Ordinary reads and searches give no decision (env templates, source, README, `.github`, Grep pattern without path, relative path) | pre-file:65 silent on ordinary (loop) | pre-file.js (body) | unit | unit/pre-file.test.js (PF-02 rows, lite config); under absent, invalid, lite and full config (PF-24) |
| PF-03 | The file rules give the same answer with absent, invalid, lite and full config (D9) | pre-file:55, pre-file:65 | pre-file.js (body), lib/config.js | unit | unit/pre-file.test.js uses one config for PF-01/02 (D9); fallbacks in unit/config.test.js |
| PF-04 | Glob patterns and Grep globs that name sensitive files are denied (`**/*.pem`, `**/.env`, `*.key`) | pre-file:77 Glob and Grep globs | pre-file.js (body) | unit | unit/pre-file.test.js (PF-04 rows) |
| PF-05 | Writes to the config file ask at every level; reads never | pre-file:84 config asks | pre-file.js (body) | unit | unit/pre-file.test.js (PF-05 rows: 4 tools in full, absent/invalid/lite) |
| PF-06 | Dependency manifests written by the needle give no decision (package.json, pyproject, Cargo, requirements, go.mod, csproj) | pre-file:99 manifests | pre-file.js (body) | unit | unit/pre-file.test.js (PF-06 rows) |
| PF-07 | Writes under the plugin directory, Claude settings and agent files ask in full only; reads and other `.claude` folders do not | pre-file:109 plugin dir and settings | pre-file.js (body) | unit | unit/pre-file.test.js (PF-07 rows); the wrapper passes process.env (PF-07/08/09/23 need it): smoke/pre-file.test.js (a real spawn denies a Write to `<data>/state/x/base-sha`) |
| PF-08 | Every tool is denied on the plugin state directory (verdicts, base-sha, diffs, other projects, the state root) from a project at any level | pre-file:134 state directory | pre-file.js (body) | unit | unit/pre-file.test.js (PF-08 rows) |
| PF-09 | Without a data directory no state path is decided | pre-file:134 | pre-file.js (body) | unit | unit/pre-file.test.js (PF-09) |
| PF-10 | Read of the diff file is allowed for the judge and the two reviewers only | pre-file:153 diff file exception | pre-file.js (body) | unit | unit/pre-file.test.js (PF-10 rows per agent type) |
| PF-11 | The diff exception is narrow: not verdict files, other projects, `.json`, and not write or search tools, even for the judge | pre-file:163 exception narrow | pre-file.js (body) | unit | unit/pre-file.test.js (PF-11 rows) |
| PF-12 | When the caller is not identified, Read of the diff file is allowed and Read of a verdict file is denied | pre-file:177 caller not identified | pre-file.js (body) | unit | unit/pre-file.test.js (PF-12 rows) |
| PF-13 | Unreadable input blocks the call: exit 2, empty stdout, hook-failed message | pre-file:183 blocks on unreadable input | lib/io.js (runSecurityHook) | smoke | tests/hooks/smoke/pre-file.test.js (unreadable input) |
| PF-14 | A check that throws blocks the call (exit 2) | pre-file:192 blocks when the check throws | lib/io.js (runSecurityHook), pre-file.js (body) | smoke | tests/hooks/smoke/pre-file.test.js (check throws) |
| PF-15 | Sensitive files reached through a linked directory are denied for every tool, also a new file under the link and a Glob into it | pre-file:202 linked directory | pre-file.js (body) | unit | unit/pre-file.test.js (PF-15 rows) |
| PF-16 | File links are followed, also to a missing target; links to ordinary files and link loops are allowed | pre-file:216 file links (skip: no symlink privilege) | pre-file.js (body) | unit | unit/pre-file.test.js (PF-16 rows, skipped on EPERM) |
| PF-17 | The full-level protections (config ask, `.claude` ask, state deny) hold through links in both directions | pre-file:237 protections through links | pre-file.js (body) | unit | unit/pre-file.test.js (PF-17, 3 rows) |
| PF-18 | Input without a usable path gives exit 0 and no output | pre-file:253 no usable path | pre-file.js (body) | unit | unit/pre-file.test.js (PF-18: null decision; exit 0 and empty output stay in smoke) |
| PF-19 | Files matching testPaths give no decision, but protected files among them still ask | pre-file:262 testPaths | pre-file.js (body) | unit | unit/pre-file.test.js (PF-19 rows) |
| PF-20 | Globs aimed at sensitive files are denied however they are written (wildcards, classes, braces, nested braces, several globs, negation) | pre-file:272 globs aimed at sensitive | pre-file.js (body) | unit | unit/pre-file.test.js (PF-20 rows) |
| PF-21 | Ordinary globs give no decision | pre-file:272 | pre-file.js (body) | unit | unit/pre-file.test.js (PF-21 rows) |
| PF-22 | A glob with too many alternatives blocks the call | pre-file:291 too many alternatives | pre-file.js (body) | unit | unit/pre-file.test.js (PF-22: run throws; the exit 2 is the wrapper, PF-14) |
| PF-23 | A leading `~` is read as the home directory | pre-file:296 leading tilde | pre-file.js (body) | unit | unit/pre-file.test.js (PF-23, 4 rows with an injected home); homeDirOf itself in unit/match.test.js |
| PF-24 | The coordinator cannot edit project files except documents and exempt config files (also relative paths and paths through a link), with a reason naming `cimosa:needle` | pre-file:308 coordinator cannot edit | pre-file.js (body) | unit | unit/pre-file.test.js (PF-24 rows, lite and full) |
| PF-25 | Allowed for the coordinator: documents, files outside the project; the config file asks; subagents (needle, general-purpose) can edit | pre-file:308 | pre-file.js (body) | unit | unit/pre-file.test.js (PF-25 rows, lite and full) |
| PF-26 | The coordinator cannot Read project code (source, tests, manifests, CLAUDE.md), with the exact reason | pre-file:334 coordinator cannot read | pre-file.js (body) | unit | unit/pre-file.test.js (PF-26 rows, lite and full) |
| PF-27 | The coordinator cannot Grep the project (project root, subfolder, relative path, no path, glob only, type only) | pre-file:334 | pre-file.js (body) | unit | unit/pre-file.test.js (PF-27 rows, lite and full) |
| PF-28 | Allowed for the coordinator: reading documents and exempt files, files outside the project, any Glob; subagents can Read and Grep | pre-file:334 | pre-file.js (body) | unit | unit/pre-file.test.js (PF-28 rows, lite and full) |

## S6 State

| id | behavior | current tests | module | layer | new owner |
|---|---|---|---|---|---|
| ST-01 | Git state of a repository with commits: repository, has commits, root | state:26 repo with commits | lib/state.js | integration | integration/state.test.js ST-01 |
| ST-02 | Git state of a repository without commits | state:33 repo without commits | lib/state.js | integration | integration/state.test.js ST-02 |
| ST-03 | Git state of a non-git directory | state:40 non-git directory | lib/state.js | integration | integration/state.test.js ST-03 |
| ST-04 | A subfolder resolves to the repository root (git state and project root) | state:45 subfolder resolves to root | lib/state.js | integration | integration/state.test.js ST-04; smoke/pre-file.test.js (subfolder row); integration/state.test.js ST-04 (second test): the project key of a backslash cwd equals that of the toplevel git reports (win32) |
| ST-05 | The git helper uses the given cwd, not the process cwd | state:53 uses given cwd | lib/state.js | integration | integration/state.test.js ST-05 |
| ST-06 | Git state on the Cimosa checkout itself (depends on the checkout, see report) | state:59 on the Cimosa repository | lib/state.js | integration | dropped: it passes only when the plugin is the root of its own checkout; ST-01 and ST-04 own the behavior on temp repositories |
| ST-07 | A non-existing cwd counts as non-git | state:65 non-existing cwd | lib/state.js | integration | integration/state.test.js ST-07 |
| ST-08 | The state directory is per project under `CLAUDE_PLUGIN_DATA`, stable for one project | state:69 state dir per project | lib/state.js | unit | unit/state.test.js ST-08 |
| ST-09 | Diff files live in `<state>/diffs/<hash>.diff` | state:79 diff file path | lib/state.js | unit | unit/state.test.js ST-09 |
| ST-10 | A missing `CLAUDE_PLUGIN_DATA` disables state with a warning | state:84 missing data dir | lib/state.js | unit | unit/state.test.js ST-10 |
| ST-11 | The project key is the same for a backslash cwd and a forward-slash git toplevel | state:90 project key | lib/state.js | unit | unit/state.test.js ST-11 (the project-root half is in integration/state.test.js ST-04) |
| ST-12 | A file with more than 2000 changed lines is listed with its counts instead of its hunks (tracked and untracked) | state:98 more than 2000 lines | lib/state.js | integration | integration/state-diff.test.js ST-12 (a.txt without trailing newline: the listing is `+2001 -1`, the old regex) |
| ST-13 | The diff hash is deterministic for an unchanged state, changes with content, and lists files in order | state:110 diffHash | lib/state.js | integration | integration/state.test.js ST-13 |
| ST-14 | The diff uses baseSha instead of HEAD, and the empty tree without commits | state:122 baseSha and empty tree | lib/state.js | integration | integration/state.test.js ST-14 |
| ST-15 | An unreachable baseSha gives a non-empty diff and a warning | state:137 unreachable baseSha | lib/state.js | integration | integration/state.test.js ST-15 |
| ST-16 | Sensitive files never appear in the diff; the count of changed sensitive files does | state:144 sensitive files | lib/state.js | integration | integration/state-diff.test.js ST-16 |
| ST-17 | baseSha helpers round-trip and treat garbage as absent | state:158 baseSha helpers | lib/state.js | unit | unit/state.test.js ST-17 |
| ST-18 | Verdicts are one atomic file per hash and agent type; corrupt JSON reads as absent | state:167 verdict files | lib/state.js | unit | unit/state.test.js ST-18 |
| ST-19 | A diff file is written once and never overwritten | state:180 diff file once | lib/state.js | unit | unit/state.test.js ST-19 |
| ST-20 | Git is never run from the project directory (a `git.exe` in the project is not used) | state:193 git not run from project dir (skip: not win32) | lib/state.js | integration | integration/state.test.js ST-20 |
| ST-21 | A nested repository is compared without running the programs its configuration names; the hash follows its content | state:206 nested repository | lib/state.js | integration | integration/state.test.js ST-21 |
| ST-22 | The diff shows where an untracked link points, never what is behind it | state:233 untracked link (skip: no symlink privilege) | lib/state.js | integration | integration/state-diff.test.js ST-22 |
| ST-23 | Untracked names with leading spaces are read as they are and start on their own line | state:252 leading spaces | lib/state.js | integration | integration/state-diff.test.js ST-23 |
| ST-24 | The review snapshot is empty for an exempt-only diff, and never empty when git cannot list the changes (unreachable baseSha, non-git cwd) | stop:498 review snapshot never empty | lib/state.js, lib/review-exemption.js | integration | integration/state.test.js ST-24 |
| ST-25 | The diff hash changes when a binary file or a sensitive file changes, although the diff text does not show it | stop:507 changes the diff text cannot show | lib/state.js | integration | integration/state-diff.test.js ST-25 (two tests: the binary file alone, the sensitive file alone) |
| ST-26 | A diff that git cannot compute is reported as failed, not as empty | stop:523 git cannot compute, review-gate:637 empty vs failed | lib/state.js | integration | integration/state-diff.test.js ST-26 |

## S7 Gate and stop

| id | behavior | current tests | module | layer | new owner |
|---|---|---|---|---|---|
| GT-01 | The gate blocks and lists the agent types without a verdict for the current hash; a PASS for an older hash does not count | review-gate:308 blocks listing missing | stop.js (body), lib/state.js | unit | unit/gate-decision.test.js GT-01; integration/stop-skip.test.js GT-01 (the old test through runStop: stale PASS, missing reviewer listed, neither hash validated); integration/stop-git.test.js GT-03 GT-06 (the current hash is not validated after the block) |
| GT-02 | Three PASS verdicts validate the hash, advance baseSha and reset the failed-round counter | review-gate:323 three PASS | stop.js (body), lib/state.js | unit | unit/gate-decision.test.js GT-02 (the gate passes); integration/stop-git.test.js SC-08 GT-02 (validation, baseSha, counter reset); the stop itself (runStop): integration/stop-git.test.js SC-08 GT-02 |
| GT-03 | Checks cached green are not run again when only verdicts are missing, when the round failed or when the diff is green | review-gate:336 cached green, stop:181 cached green | stop.js (body) | integration | integration/stop-git.test.js GT-03 GT-06 (the checks run once on a diff with verdicts missing; after that no command runs again, with a failing command ready, for the failed round and for the validation by the three PASS; also right after the verdictMissing block: the checks again with a failing runner give verdictMissing and no call); through runStop: integration/stop-git.test.js GT-03 GT-06, integration/stop-skip.test.js GT-03 (cached green, failing stub never called) |
| GT-04 | A failed round is counted once per hash; the third consecutive failed round blocks once, then escapes without validating; another hash goes through the gate again | review-gate:347 failed round counted once | stop.js (body), lib/state.js | unit | unit/gate-decision.test.js GT-04; integration/stop-escape.test.js GT-04 (the old test through runStop: rounds counted once, the third blocks, the next stop is silent with no check run and escapedHash set, baseSha at HEAD, not validated, another hash goes through the gate) |
| GT-05 | The third failed round gives the "rethinking" reason exactly once | review-gate:375 rethink once | stop.js (body) | unit | unit/gate-decision.test.js GT-05; integration/stop-escape.test.js GT-04 (rethinking only in the block of round 3) |
| GT-06 | A pass between failed rounds resets the counter: rounds count only when consecutive | review-gate:386 pass resets counter | stop.js (body) | integration | integration/stop-git.test.js GT-03 GT-06 (the counter was 2, the real validation of SC-08 GT-02 reset it, so the next failed round is the first and gives no rethinking); integration/stop-escape.test.js GT-06 (two real failed stops, a real pass, a failed round with no rethinking and counter 1) |
| GT-07 | An incomplete set of verdicts with a FAIL is not a round | review-gate:406 incomplete set | stop.js (body) | unit | unit/gate-decision.test.js GT-07 |
| GT-08 | At lite level and with absent config the stop hook does nothing, even with a diff | review-gate:414 lite inactive, stop:82 lite and absent | stop.js (body) | unit | unit/gate-decision.test.js GT-08 (decideProject; no output and exit 0 are in smoke/stop.test.js); integration/stop-skip.test.js GT-08 (the old test through runStop on a real project with a diff: lite and absent config, silent, no check, nothing validated) |
| GT-09 | Verdicts delivered only through the handback count; those for an older diff do not | review-gate:421 handback only | stop.js (body), lib/verdicts.js | integration | integration/verdicts.test.js GT-09; integration/subagent-start.test.js GT-09 (real start hook, handback and closing message; an edit; runStop blocks, then validates) |
| GT-10 | The turn ends unvalidated, with a warning, while every missing reviewer runs on the current diff; the gate applies again when they finish | review-gate:449 reviewers running | stop.js (body) | unit | unit/gate-decision.test.js GT-10; integration/stop-gate.test.js GT-10 (the old test through runStop, with an empty commit moving HEAD: while the reviewers run, not validated, baseSha unchanged, escapedHash null; then PASS verdicts validate) |
| GT-11 | The gate blocks when a missing reviewer is not provably running on the current diff (finished without verdict, failed, completed, unknown id, other agent type, not a subagent, no or malformed task list) | review-gate:471 not provably running | stop.js (body) | unit | unit/gate-decision.test.js GT-11 (one test per case) |
| GT-12 | The gate blocks when the running reviewers started on an older diff or one already failed | review-gate:492 older diff or failed | stop.js (body) | unit | unit/gate-decision.test.js GT-12 (two tests) |
| GT-13 | A document does not ask for a new review of validated code (uncommitted, committed, both, after baseSha advanced, after partly committed code) | review-gate:525 document after validated code | stop.js (body), lib/review-exemption.js | integration | integration/stop-review.test.js GT-13 (three tests, ordered: uncommitted and committed, partly committed, after baseSha advanced); through runStop: integration/stop-docs.test.js GT-13 (two tests) |
| GT-14 | Any code change after validation asks for a new review (tracked, new, reviewed new file, deletion, revert), also with a document and also committed | review-gate:545 code change after validation | stop.js (body), lib/state.js | integration | integration/stop-review.test.js GT-14 (one test per change, ordered: validated, then the change; the gate asks for verdicts; one with a document, committed); the old matrix through runStop: integration/stop-gate.test.js GT-14 (5 changes x uncommitted/committed, each with a document, on its own copy of a validated project: 10 tests) |
| GT-15 | A document next to unreviewed code does not replace its review | review-gate:564 document next to unreviewed | stop.js (body) | integration | integration/stop-review.test.js GT-15 (a document alone passes the gate; next to unreviewed code the gate still asks for verdicts); through runStop: integration/stop-docs.test.js GT-15 |
| GT-16 | A document written while the reviewers run keeps them running and their verdicts valid | review-gate:573 document while reviewers run | stop.js (body) | integration | integration/stop-review.test.js GT-16 (the gate keeps the running reviewers running after a document is written; the verdicts stay valid: GT-13); through runStop: integration/stop-docs.test.js GT-16 |
| GT-17 | A document neither clears a FAIL, counts a new round, nor widens the escape to other diffs | review-gate:582 document and FAIL | stop.js (body) | unit | unit/gate-decision.test.js GT-17; integration/stop-escape.test.js GT-17 (the old test through runStop, up to the escape and the diffs after it) |
| GT-18 | Verdicts recorded for an empty review never cover source files that the checks change | review-gate:603 empty review verdicts | stop.js (body) | unit | unit/gate-decision.test.js GT-18; integration/stop-exempt.test.js SC-09 EX-06 GT-18; through runStop with a runner that edits a source file: integration/stop-exempt.test.js GT-18 |
| GT-19 | State written by 0.1.0 neither crashes the gate nor counts as a review | review-gate:612 state from 0.1.0 | stop.js (body), lib/state.js | unit | unit/gate-decision.test.js GT-19; integration/stop-gate.test.js GT-19 (the old test through runStop: old verdicts and agent hashes block, an old validation is silent, a document next to it blocks) |
| RE-01 | Config files and documents are exempt from review, whatever their case | review-exemption:8 config and documents | lib/review-exemption.js | unit | unit/review-exemption.test.js RE-01 (one test per file name) |
| RE-02 | Code, agent instructions, test files and dependency files are not exempt | review-exemption:18 code not exempt | lib/review-exemption.js | unit | unit/review-exemption.test.js RE-02 (one test per file name) |
| RE-03 | Only regular non-executable files are exempt; additions and deletions count as such | review-exemption:28 modes | lib/review-exemption.js | unit | unit/review-exemption.test.js RE-03 |
| SC-01 | An empty diff skips the checks and runs nothing | stop:95 skips empty diff | stop.js (body) | unit | unit/stop-checks.test.js SC-01 (isAlreadyHandled); integration/stop-skip.test.js SC-01 (through runStop with a failing runner: nothing runs, so the skip in decideStop is what is tested) |
| SC-02 | On a diff the checks run in the order lint, typecheck, architecture, test; green validates and advances baseSha | stop:102 runs in order | stop.js (body) | unit | unit/stop-checks.test.js SC-02 (order, cwd, a check without command is not run); integration/stop-git.test.js SC-08 GT-02 (validation, baseSha); integration/stop-real.test.js SC-02 (four commands through runStop: order, green, validated, baseSha) |
| SC-03 | An already validated diff is skipped on the next run | stop:114 skips validated diff | stop.js (body) | unit | unit/stop-checks.test.js SC-03; integration/stop-skip.test.js SC-03 (the old second-run check restored: 2 runner calls after both stops; a diff validated in the state alone is skipped with a failing runner) |
| SC-04 | A diff equal to escapedHash is skipped | stop:123 skips escapedHash | stop.js (body) | unit | unit/stop-checks.test.js SC-04; integration/stop-skip.test.js SC-04 (through runStop: the escaped diff is skipped with a failing runner, another diff runs the checks) |
| SC-05 | A failing check blocks with the output tail and nothing runs after it (lint, typecheck, architecture, test) | stop:133 blocks with output tail (loop) | stop.js (body), lib/command-runner.js | unit | unit/stop-checks.test.js SC-05 (4 tests, plus a timed-out command); integration/stop-real.test.js SC-05 (the real runner, each of the four failing in turn: the block has the real output marker, nothing runs after it, not validated) |
| SC-06 | The final message does not need the test command when stop ran the test itself and it passed | stop:146 final message without test command | stop.js (body) | unit | behavior no longer exists: removed by commit 05d9b77 (hasTestEvidence and buildMissingEvidenceReason deleted from stop.js); grep of hooks/ for evidence, last_assistant_message, final message and transcript finds only subagent-stop.js and lib/verdicts.js (verdict of a reviewer). docs/reference.md:143 ("and so does the missing test evidence") is stale |
| SC-07 | No test evidence is needed when no test command is configured | stop:160 no test command | stop.js (body) | unit | behavior no longer exists: same removal (05d9b77); a check without a command is skipped (unit/stop-checks.test.js SC-02) |
| SC-08 | A change committed after baseSha was set is blocked and checked; baseSha then advances | stop:168 committed after baseSha | stop.js (body), lib/state.js | integration | integration/stop-git.test.js SC-08 GT-02; the stop itself: integration/stop-git.test.js SC-08 GT-02 (runStop, then a second stop that skips) |
| SC-09 | Files changed while the checks run need checks and a review of their own | stop:190 changed while checks run | stop.js (body), lib/state.js | integration | integration/stop-exempt.test.js SC-09 EX-06 GT-18 (the block with its warning, then the validation of the new diff without running the checks again); integration/stop-real.test.js SC-09 (real touch command, 8 runs, text in the block) |
| SC-10 | An unreachable baseSha is a non-empty diff: warns, runs the checks, realigns baseSha on success; a failing check message includes the warning | stop:208 unreachable baseSha | stop.js (body), lib/state.js | integration | integration/stop-base.test.js SC-10 (realigned on success, the notice); unit/stop-checks.test.js SC-10 SC-11 (warning in the failing check message); ST-15 (the warning); integration/stop-base.test.js SC-10 (second test: failing lint with an unreachable baseSha through runStop) |
| SC-11 | Without baseSha the diff is against HEAD, with a warning | stop:223 without baseSha | stop.js (body), lib/state.js | integration | integration/stop-base.test.js SC-11 (a failing check of a run without baseSha carries the warning; the old success path through runStop, uncommitted and committed: NOT reviewed notice, /baseSha is missing/ on stderr, both checks run, baseSha realigned to HEAD) |
| SC-12 | Without `CLAUDE_PLUGIN_DATA` or outside git the checks always run, with a warning | stop:241 no data dir or not git | stop.js (body) | integration | integration/stop-failures.test.js SC-12 (the old count restored: twice without a data directory, 2 x 2 checks) |
| SC-13 | Stop works in an unborn repository with changes | stop:257 unborn repository | stop.js (body), lib/state.js | integration | integration/stop-failures.test.js SC-13; the stop run in an unborn repository (runStop, validated) |
| KL-01 | A command that passes its deadline is reported as timed out and its whole process tree is killed | stop:274 kills the process tree | lib/command-runner.js | integration | integration/stop-kill.test.js KL-01 (deadline passed as argument, stub child; a slow start is retried with a longer deadline; no duration asserted) |
| KL-02 | runCommand reports success, a failure status, and an already expired deadline | stop:289 success, failure, expired | lib/command-runner.js | integration | integration/stop-kill.test.js KL-02 |
| KL-03 | runCommand without a deadline waits for the command and reports no timeout | stop:299 no deadline | lib/command-runner.js | integration | integration/stop-kill.test.js KL-03 |
| RL-01 | The same command failing twice on the same diff releases with a "NOT validated" warning, leaves state unchanged; a new prompt blocks again | stop:312 same command fails twice | stop.js (body) | unit | unit/stop-checks.test.js RL-01 (isNoProgressRepeat and finish); through runStop: integration/stop-release.test.js RL-01 RL-02 (release chain on a command failing twice) |
| RL-02 | The first failure always blocks, even when a stop hook is already active | stop:330 first failure blocks | stop.js (body) | unit | unit/stop-checks.test.js RL-02; integration/stop-release.test.js RL-01 RL-02 |
| RL-03 | The same reviewers failing twice on the same diff release with a warning; a new prompt blocks again | stop:336 same reviewers fail twice | stop.js (body) | unit | unit/stop-checks.test.js RL-03 (the block and its cause come from findGateBlockReason on real verdict files; escapedHash stays null); integration/stop-release.test.js RL-03 |
| RL-04 | A changed diff between two failures of the same command blocks again | stop:352 diff changed | stop.js (body) | unit | unit/stop-checks.test.js RL-04; integration/stop-release.test.js RL-04 |
| RL-05 | A different command failing on the same diff blocks again | stop:360 different command | stop.js (body) | unit | unit/stop-checks.test.js RL-05; integration/stop-release.test.js RL-05 |
| RL-06 | A different set of failing reviewers blocks again | stop:370 different reviewers | stop.js (body) | unit | unit/stop-checks.test.js RL-06 (causes derived from findGateBlockReason); integration/stop-release.test.js RL-06 |
| RL-07 | The same missing verdicts twice release with a warning; a new prompt blocks again | stop:379 same verdicts missing twice | stop.js (body) | unit | unit/stop-checks.test.js RL-07; integration/stop-release.test.js RL-07 |
| RL-08 | A changed diff or set of missing verdicts blocks again | stop:393 diff or missing set changed | stop.js (body) | unit | unit/stop-checks.test.js RL-08 (two tests; causes derived from findGateBlockReason); integration/stop-release.test.js RL-08 |
| RL-09 | A corrupt stored previous block counts as no previous block | stop:404 corrupt previous block | stop.js (body), lib/state.js | unit | unit/stop-checks.test.js RL-09; integration/stop-release.test.js RL-09 |
| EX-01 | An exempt-only diff is validated without verdicts (tracked, untracked, committed, deleted) | stop:423 exempt-only validated | stop.js (body), lib/review-exemption.js | integration | integration/stop-exempt.test.js EX-01 (tracked, untracked, committed and deleted, each through runStop: the checks run, validated without verdicts, baseSha at HEAD); the four kinds as empty review snapshots in integration/stop-review.test.js EX-01 EX-03 EX-04 EX-05 EX-07 |
| EX-02 | An exempt-only diff still blocks on a failing check | stop:447 exempt-only failing check | stop.js (body) | unit | unit/stop-checks.test.js EX-02; through runStop: integration/stop-exempt.test.js EX-02 |
| EX-03 | Verdicts are required when any changed path is not exempt (source, manifests, `.gitignore`, `.mcp.json`, `.claude`, nested config, `.env`) | stop:453 not exempt | stop.js (body), lib/review-exemption.js | unit | unit/review-exemption.test.js EX-03 (one test per path); integration/stop-review.test.js EX-03 (the 15 paths of the old stop test, each written next to an exempt config change in a real repository: the real review snapshot is not empty); `.env` in integration/stop-review.test.js EX-01 EX-03 EX-04 EX-05 EX-07; through runStop: integration/stop-exempt-paths.test.js EX-03 (the 15 paths: block with NO_VERDICT) |
| EX-04 | Verdicts are required when a tracked sensitive file changes next to an exempt one | stop:467 sensitive next to exempt | stop.js (body), lib/state.js | integration | integration/stop-review.test.js EX-01 EX-03 EX-04 EX-05 EX-07 (non-empty review: no run); through runStop: integration/stop-exempt.test.js EX-04 |
| EX-05 | Verdicts are required for a source file renamed to an exempt name | stop:477 renamed to exempt | stop.js (body), lib/state.js | integration | integration/stop-review.test.js EX-01 EX-03 EX-04 EX-05 EX-07; through runStop: integration/stop-exempt.test.js EX-05 (`git mv a.txt .editorconfig`, uncommitted and committed) |
| EX-06 | Verdicts are required when the checks of an exempt-only diff change a source file | stop:485 checks change source | stop.js (body) | integration | integration/stop-exempt.test.js SC-09 EX-06 GT-18; real touch command: integration/stop-real.test.js EX-06 |
| EX-07 | Verdicts are required for an exempt-only diff when baseSha is unreachable | stop:491 unreachable baseSha | stop.js (body), lib/state.js | integration | integration/stop-review.test.js EX-01 EX-03 EX-04 EX-05 EX-07; ST-24; through runStop: integration/stop-exempt.test.js EX-07 |
| SG-01 | Changes the diff text cannot show (binary, sensitive) are never taken as already validated: the next stop checks and blocks again | stop:507 not taken as validated | stop.js (body) | integration | integration/stop-git.test.js SG-01 (two tests, binary alone and sensitive alone: the same diff text, the validated files are skipped through runStop, the changed ones are not, the stop runs the checks and blocks); integration/state-diff.test.js ST-25 (the hash) |
| SG-02 | A diff that git cannot compute blocks, then releases as not validated, and is never validated | stop:523 git cannot compute | stop.js (body) | integration | integration/stop-failures.test.js SG-02 (block, release as not validated, never validated; after the repair the next stop blocks for verdicts and the repaired diff is not validated); integration/state-diff.test.js ST-26 (failed snapshot) |
| SG-03 | A commit that differs from the checked files does not become the new starting point | stop:537 commit differs from checked files | stop.js (body), lib/state.js | integration | integration/stop-failures.test.js SG-03 (the old test, every step through the stop in process: the commit is checked and baseSha stays, a second stop uses the cached checks, after a checkout the stop blocks and the checks run again, and a validation of the committed files moves baseSha to HEAD) |
| SG-04 | A snapshot that may leave changes out (unreliable, or the base was lost) never counts as validated, escaped or empty | stop:507 not taken as validated | stop.js (body) | unit | unit/stop-checks.test.js SG-04; integration/stop-skip.test.js SG-04 (through runStop: a lost base and an unreliable snapshot with the hash marked validated and escaped still run the checks or block) |
| VD-01 | The last strictly matching verdict line wins; malformed, indented, quoted, lower-case or missing lines record nothing | review-gate:213 parsing | lib/verdicts.js | unit | unit/verdict-parsing.test.js VD-01 |
| VD-02 | subagent-stop records the verdict under the hash saved at start, even if the diff changed since | review-gate:192 subagent-stop under start hash | lib/verdicts.js, subagent-stop.js | integration | integration/verdicts.test.js VD-02; smoke/subagent-stop.test.js; real start hook, an edit, then the closing message: integration/subagent-start.test.js VD-02 (nothing under the current hash) |
| VD-03 | subagent-stop records nothing without a start record | review-gate:205 no start record | lib/verdicts.js | integration | integration/verdicts.test.js VD-03 |
| VD-04 | post-handback records the verdict of the delivered report under the hash saved at start | review-gate:237 post-handback | lib/verdicts.js, post-handback.js | integration | integration/verdicts.test.js VD-04; smoke/post-handback.test.js; real start hook, an edit, then the handback PASS and FAIL: integration/subagent-start.test.js VD-04 |
| VD-05 | The closing message after a handback never erases its verdict or turns a FAIL into a PASS | review-gate:251 closing message | lib/verdicts.js | integration | integration/verdicts.test.js VD-05 |
| VD-06 | A new agent can replace the FAIL of an earlier agent on the same diff | review-gate:266 new agent replaces FAIL | lib/verdicts.js | integration | integration/verdicts.test.js VD-06 |
| VD-07 | post-handback ignores other agent types, a missing agent type, unknown agents, lite level and reports without a strict verdict line | review-gate:276 post-handback ignores | lib/verdicts.js | integration | integration/verdicts.test.js VD-07 (two tests; the outside-a-repository one asserts the data dir stays empty) |

## S8 Other hooks

| id | behavior | current tests | module | layer | new owner |
|---|---|---|---|---|---|
| SA-01 | subagent-start injects a small diff with the hash and the anti-steering instruction, and records agent_id to hash; no diff file is written | review-gate:82 small diff | subagent-start.js (body) | integration | integration/subagent-start.test.js SA-01 |
| SA-02 | A large diff is written to a file once, with path and line count in the context, sensitive files excluded; a second agent does not rewrite it | review-gate:95 large diff | subagent-start.js (body) | integration | integration/subagent-start.test.js SA-02 |
| SA-03 | subagent-start and subagent-stop are silent for other agent types, a missing agent_id and no data directory | review-gate:116 silent cases | subagent-start.js (body), lib/review-agents.js | integration | integration/subagent-start.test.js SA-03 (subagent-start silent for other types, a missing agent_id and no data directory; subagent-stop through recordVerdict silent for other types, with no data directory for a reviewer that started, and with no agent_id: no verdict written) |
| SA-04 | Lite: reviewers receive the work of the branch, committed or not, and nothing is recorded | review-gate:146 lite branch work | subagent-start.js (body), lib/state.js | integration | integration/subagent-start-lite.test.js SA-04 |
| SA-05 | Lite on the main branch: reviewers receive what is not pushed, or what is not committed when there is no remote | review-gate:158 lite main branch | subagent-start.js (body), lib/state.js | integration | integration/subagent-start-lite.test.js SA-05 |
| SA-06 | Lite: a project without commits is reviewed from its first file | review-gate:171 lite no commits | subagent-start.js (body), lib/state.js | integration | integration/subagent-start-lite.test.js SA-06 |
| SA-07 | Lite: only the copy of the latest large change is kept | review-gate:178 lite one copy | subagent-start.js (body), lib/state.js | integration | integration/subagent-start-lite.test.js SA-07 |
| SA-08 | subagent-start uses the project testPaths for the review key | review-gate:626 testPaths review key | subagent-start.js (body) | integration | integration/subagent-start.test.js SA-08 (the last stop check is in process) |
| SA-09 | subagent-start tells an empty diff (unreachable baseSha warning, nothing to review) from a diff git cannot compute ("do not return PASS") | review-gate:637 empty vs failed | subagent-start.js (body) | integration | integration/subagent-start.test.js SA-09 |
| HJ-01 | hooks.json limits the subagent hooks to the three cimosa agents and not to other plugins | review-gate:51 matcher | hooks/hooks.json | unit | unit/hooks-json.test.js HJ-01 |
| HJ-02 | hooks.json registers the expected events, matchers and timeouts in exec form | scripts:13 registers events | hooks/hooks.json | unit | unit/hooks-json.test.js HJ-02 |
| HJ-03 | The plugin adds no MCP server | scripts:36 no MCP server | .claude-plugin/plugin.json | unit | unit/hooks-json.test.js HJ-03 |
| HJ-04 | Only the PreToolUse security hooks block the action when they fail | scripts:42 onFailure | hooks/hooks.json | unit | unit/hooks-json.test.js HJ-04 |
| HJ-05 | post-edit, post-handback, subagent-start, subagent-stop, turn-start and stop are silent no-ops that exit 0 on empty, invalid and irrelevant input | scripts:54 silent no-op (loop, 6 scripts) | lib/io.js (runHook) | smoke | tests/hooks/smoke/{post-edit,post-handback,subagent-start,subagent-stop,turn-start,stop}.test.js (unreadable input, crash); silent on `{}` and a foreign Bash payload too, with stderr empty (smoke/*.test.js, `SILENT_INPUTS`, SCR-04) |
| TS-01 | A turn without changes runs nothing and only warns about pending work | turn-start:62 no changes | turn-start.js (body), stop.js (body) | integration | integration/turn-start-checks.test.js TS-01 (through the stop, in process: no check runs, only the NOT validated notice, the diff stays unvalidated); every prompt and stop of the turn tests asserts null output and empty stderr (helpers.js makeScoper, TS-00) |
| TS-02 | A turn that writes only documents runs nothing; silent without other pending work, warns with it | turn-start:71 only documents | turn-start.js (body), stop.js (body) | integration | integration/turn-start-checks.test.js TS-02 (through the stop: a document-only turn is silent, with other pending work only warns, no check runs) |
| TS-03 | A turn that changes code, agent instructions or the plugin config runs the checks | turn-start:83 code runs checks | turn-start.js (body), stop.js (body) | integration | integration/turn-start.test.js TS-03 (each kind of change moves the code snapshot and the stop runs the checks, 2 runner calls; a document leaves the snapshot unchanged) |
| TS-04 | Committed changes of the turn are checked; committing earlier pending work is not a change | turn-start:98 committed changes | turn-start.js (body), stop.js (body) | integration | integration/turn-start.test.js TS-04 (committed changes block after 2 runner calls; committing earlier pending work only warns and runs 0 checks, both through the stop) |
| TS-05 | Pending work is checked whole at the next turn that changes code | turn-start:114 pending work whole | turn-start.js (body), stop.js (body) | integration | integration/turn-start-checks.test.js TS-05 (write, prompt, stop warns only, prompt, write b.js, review, stop null; the review covers the pending file too) |
| TS-06 | Validated uncommitted work gives no warning after a later document edit | turn-start:126 validated then document | stop.js (body) | integration | integration/turn-start-checks.test.js TS-06 (through the stop: validated work, prompt, a document, stop null with no further check) |
| TS-07 | After a release on a repeated failure, questions do not run the checks again | turn-start:138 after a release | stop.js (body) | integration | integration/turn-start-checks.test.js TS-07 (prompt, stop blocks, stop released, then prompt and two stops only warn; runner calls stay at 2) |
| TS-08 | A prompt that arrives before the turn is closed does not hide its changes | turn-start:152 prompt before close | turn-start.js (body) | integration | integration/turn-start.test.js TS-08 (through the stop: it blocks after the second prompt and again after a third) |
| TS-09 | The turn stays open while a subagent is running | turn-start:162 subagent running | stop.js (body) | integration | integration/turn-start-checks.test.js TS-09 (through the stop: a stop with a running subagent leaves the turn open, so the next stop that follows a change blocks) |
| TS-10 | Each session has its own turn; without a recorded turn the checks run | turn-start:172 each session | turn-start.js (body), lib/state.js | integration | integration/turn-start-checks.test.js TS-10 (through the stop: another session has its own turn, a session without a record or without an id runs the checks) |
| TS-11 | An unknown or unreachable baseSha never skips the checks | turn-start:181 unreachable baseSha | stop.js (body) | integration | integration/turn-start-checks.test.js TS-11 (prompt after breaking baseSha, through the stop: it still blocks and runs the checks) |
| TS-12 | The prompt records a starting point when there is none, so later commits are reviewed | turn-start:195 records starting point | turn-start.js (body) | integration | integration/turn-start.test.js TS-12 |
| TS-13 | Moving to another directory does not leave the project of the turn unchecked | turn-start:206 other directory | turn-start.js (body), stop.js (body), lib/state.js | integration | integration/turn-start-projects.test.js TS-13 (block from another directory, review passed then stop null, new prompt and change blocks again) |
| TS-14 | A project entered during the turn is checked too; a removed one is ignored | turn-start:224 project entered or removed | turn-start.js (body), stop.js (body), lib/state.js | integration | integration/turn-start-projects.test.js TS-14 (one dispatcher runner keyed by the cwd of the check: [0, 2] calls for the first and the second project; after the first project is removed, review then stop null) |
| SS-01 | SessionStart context reports the level and stays under 2000 characters | session-start:42 emits context | session-start.js (body) | unit | unit/session-start.test.js SS-01 |
| SS-02 | The context names the skills Claude picks on its own and the coordinator guidance | session-start:50 names skills | session-start.js (body) | unit | unit/session-start.test.js SS-02 |
| SS-03 | The configured level is reported and the context stays bounded with many warnings | session-start:56 configured level | session-start.js (body) | unit | unit/session-start.test.js SS-03 |
| SS-04 | An invalid level falls back to lite with a warning | session-start:66 invalid level | session-start.js (body) | unit | unit/session-start.test.js SS-04 |
| SS-05 | The pyramid shape and its default level are named when the key is absent | session-start:82 pyramid line | session-start.js (body) | unit | unit/session-start.test.js SS-05 |
| SS-06 | The diamond shape and its default level are named | session-start:86 diamond line | session-start.js (body) | unit | unit/session-start.test.js SS-06 |
| SS-07 | In the worst case the shape line and the testShape warning stay within the cap (1900) | session-start:94 worst case | session-start.js (body) | unit | unit/session-start.test.js SS-07 |
| SS-08 | Missing companion plugins are recommended, with the commands to install them | session-start:106 recommends missing | session-start.js (body) | unit | unit/session-start.test.js SS-08 |
| SS-09 | The recommendation tells Claude to skip plugins it already has in the session | session-start:116 skip available | session-start.js (body) | unit | unit/session-start.test.js SS-09 |
| SS-10 | A plugin enabled in user, project or project-local settings is not recommended (ponytail, context7, playwright, modern-web-guidance) | session-start:127 enabled in settings (loop, 12), session-start:176 modern-web-guidance enabled | session-start.js (body) | unit | unit/session-start.test.js SS-10 (12 rows, plus modern-web-guidance@googlechrome) |
| SS-11 | context7 and playwright also count when configured as MCP servers (user, local, project) | session-start:136 MCP servers | session-start.js (body) | unit | unit/session-start.test.js SS-11 |
| SS-12 | A companion plugin disabled explicitly is still recommended | session-start:151 disabled explicitly | session-start.js (body) | unit | unit/session-start.test.js SS-12 |
| SS-13 | Warnings come before the recommendation | session-start:157 warnings first | session-start.js (body) | unit | unit/session-start.test.js SS-13 |
| SS-14 | A long warning list plus the recommendation is cut at the limit and the warnings survive | session-start:166 cut at limit | session-start.js (body) | unit | unit/session-start.test.js SS-14 |
| SS-15 | The recommendation is not repeated when a session continues (resume, compact, fork) | session-start:184 not repeated | session-start.js (body) | unit | unit/session-start.test.js SS-15 (resume, compact, fork) |
| SS-16 | First start sets baseSha to HEAD; a later start keeps it | session-start:190 baseSha first start | session-start.js (body), lib/state.js | integration | integration/session-start.test.js SS-16 |
| SS-17 | First start in a repository without commits sets baseSha to the empty tree | session-start:204 baseSha empty tree | session-start.js (body), lib/state.js | integration | integration/session-start.test.js SS-17 |
| SS-18 | Full level warns about missing plugin data and non-git projects; lite stays quiet | session-start:211 full warns | session-start.js (body) | integration | integration/session-start.test.js SS-18 |
| SS-19 | Garbage input gives exit 0 and no stderr | session-start:225 garbage input | lib/io.js (runHook) | smoke | tests/hooks/smoke/session-start.test.js (unreadable input) |
| PE-01 | post-edit runs nothing and prints nothing in lite and with absent config | post-edit:41 lite and absent | post-edit.js (body) | unit | unit/post-edit.test.js PE-01 (stub formatter, projectRoot injected) |
| PE-02 | post-edit formats the edited file silently on success, passing its absolute path (also with spaces) | post-edit:50 formats silently | post-edit.js (body) | smoke | tests/hooks/smoke/post-edit.test.js PE-02 (the one real formatter run: path with spaces and `&`); the command it is given: unit/post-edit.test.js PE-02 |
| PE-03 | A failing formatter gives block feedback with the formatter output | post-edit:58 formatter fails | post-edit.js (body) | unit | unit/post-edit.test.js PE-03; smoke/post-edit.test.js (the real runner captures the formatter stderr into the block message: marker asserted) |
| PE-04 | A missing format command warns once per project | post-edit:66 warns once | post-edit.js (body) | unit | unit/post-edit.test.js PE-04 |
| PE-05 | Sensitive files are never formatted | post-edit:66 never formats sensitive | post-edit.js (body) | unit | unit/post-edit.test.js PE-05 |
| PE-06 | Any file name (spaces, `&`, `^`, `;`, `$()`, quotes, `%PATH%`, newline) reaches the formatter as one literal argument in every command template | post-edit:84 odd file names | post-edit.js (body) | unit + smoke | unit/post-edit.test.js PE-06 (command line built per odd name and template); smoke/post-edit.test.js PE-06 (one test per template: the real shell and a real formatter get exactly one literal argument for every odd name of the old test, and nothing is executed or created in the project) |
| PE-07 | A file name that cmd would expand (`%USERNAME%.js`) is not formatted and a notice says so | post-edit:98 cmd expansion (skip: not win32) | post-edit.js (body) | unit | unit/post-edit.test.js PE-07 (skip: not win32) |
| PA-01 | The main session gets `run_in_background: false`, keeps every other field, with no permission decision | pre-agent:18 main session | pre-agent.js (body) | unit | unit/pre-agent.test.js PA-01 |
| PA-02 | A call without `run_in_background` also gets false | pre-agent:23 without flag | pre-agent.js (body) | unit | unit/pre-agent.test.js PA-02 |
| PA-03 | A subagent call is left unchanged | pre-agent:29 subagent call | pre-agent.js (body) | unit | unit/pre-agent.test.js PA-03 |
| IO-01 | PreToolUse deny has the documented shape | io:6 deny shape | lib/io.js | unit | unit/io.test.js IO-01 |
| IO-02 | PreToolUse ask has the documented shape | io:12 ask shape | lib/io.js | unit | unit/io.test.js IO-02 |
| IO-03 | Stop block has the documented shape | io:18 stop block shape | lib/io.js | unit | unit/io.test.js IO-03 |
| IO-04 | additionalContext for SessionStart and SubagentStart has the documented shape | io:22 additionalContext shape | lib/io.js | unit | unit/io.test.js IO-04 |
| IO-05 | No exported function can produce an allow decision | io:30 no allow | lib/io.js | unit | unit/io.test.js IO-05 |
| IO-06 | Telemetry unset or empty leaves stdout untouched and uses no file | io:55 telemetry unset | lib/io.js (emit) | unit | unit/io.test.js IO-06 (emit in process with the variable unset and empty: stdout untouched and fs.appendFileSync never called) |
| IO-07 | Telemetry set appends one JSON line per decision (script, event, decision, reason up to 300, timestamp) without changing stdout | io:61 telemetry appends | lib/io.js (emit) | unit + smoke | unit/io.test.js IO-07 (emit in process, two lines); smoke/pre-bash.test.js IO-07 (a real pre-bash spawn with CIMOSA_EVAL_TELEMETRY set: script pre-bash.js, event, decision, reason, timestamp, stdout equal to a run without it) |
| IO-08 | Telemetry to an unwritable path is swallowed | io:75 unwritable path | lib/io.js (emit) | unit | unit/io.test.js IO-08 |
| IO-09 | Telemetry describes block and context outputs and truncates long reasons to 300 | io:80 block and context | lib/io.js (emit) | unit | unit/io.test.js IO-09 |
| IO-10 | Telemetry records a systemMessage-only output as a warn decision | io:90 systemMessage warn | lib/io.js (emit) | unit | unit/io.test.js IO-10 |

### S8 extra: plan preview, study, skills (not named in plan.md, see the report)

| id | behavior | current tests | module | layer | new owner |
|---|---|---|---|---|---|
| PP-01 | A plan becomes steps, decisions, risks and the other sections | plan-preview:51 parses a plan | skills/plan-workflow/preview.js | unit | unit/plan-preview.test.js (a plan becomes steps...), moved |
| PP-02 | Windows line endings and a byte order mark change nothing | plan-preview:72 CRLF and BOM | skills/plan-workflow/preview.js | unit | unit/plan-preview.test.js (Windows line endings...), moved |
| PP-03 | An invalid plan stops with the line to fix (no steps, checkbox without code, missing colon, indented step, repeated code, link to a missing step, unclosed code block) | plan-preview:87 stops with the line (loop, 8) | skills/plan-workflow/preview.js | unit | unit/plan-preview.test.js (`<name>` stops with the line to fix, 8 rows), moved |
| PP-04 | The page holds the whole plan | plan-preview:94 page holds plan | skills/plan-workflow/preview.js | unit | unit/plan-preview.test.js (the page holds the whole plan), moved |
| PP-05 | Text in a plan cannot close the data block or change the template | plan-preview:99 hostile text | skills/plan-workflow/preview.js | unit | unit/plan-preview.test.js (text in a plan cannot close the data block...), moved |
| PP-06 | The page shows plan text only as text, sets the CSP before any style and loads nothing | plan-preview:108 text only | skills/plan-workflow/preview.js, preview.html | unit | unit/plan-preview.test.js (the page shows plan text only as text...), moved |
| PP-07 | With no config, planPreview true, an invalid value or a broken config the page is made outside the project and one line is printed | plan-preview:140 page outside project (loop, 4) | skills/plan-workflow/preview.js (CLI) | smoke | smoke/plan-preview.test.js PP-07 (4 rows), moved |
| PP-08 | planPreview false makes no page and prints "Plan preview is off" | plan-preview:152 planPreview false | skills/plan-workflow/preview.js (CLI) | smoke | smoke/plan-preview.test.js PP-08, moved |
| PP-09 | A plan that cannot be read gives one clear line, exit 1 and no page | plan-preview:160 unreadable plan | skills/plan-workflow/preview.js (CLI) | smoke | smoke/plan-preview.test.js PP-09, moved |
| PP-10 | Previews older than a day are deleted; recent ones and other folders stay | plan-preview:169 old previews | skills/plan-workflow/preview.js (CLI) | smoke | smoke/plan-preview.test.js PP-10, moved |
| PP-11 | The page opens with the system program, and only where there is a screen | plan-preview:184 opener | skills/plan-workflow/preview.js | unit | unit/plan-preview.test.js (the page opens with the system program...), moved |
| PP-12 | The plan format shown in the skill can be read by the script, and its step kinds match the drawings | plan-preview:193 skill format | skills/plan-workflow | unit | unit/plan-preview.test.js (the plan format shown in the skill...), moved |
| SY-01 | The valid example study parses to the expected object | study:37 valid example | skills/study/study.js | unit | unit/study.test.js SY-01, moved |
| SY-02 | Path is optional and zero links is valid | study:61 path optional | skills/study/study.js | unit | unit/study.test.js SY-02, moved |
| SY-03 | Item format errors name the line (malformed item, malformed link, bold bullet that is not a coded item, item under the wrong section) | study:89 error (loop), study:102 bold bullet, study:106 wrong section | skills/study/study.js | unit | unit/study.test.js SY-03, moved |
| SY-04 | Reference errors name the line (duplicate id, unknown area, unknown concept in a link, unknown or missing kind, area with no concepts, self-link, unknown concept in Path) | study:89 error (loop) | skills/study/study.js | unit | unit/study.test.js SY-04 (the rows of the error table), moved |
| SY-05 | Caps are enforced (more than 8 areas, 30 concepts, 60 links) and the caps themselves are allowed | study:89 error (loop), study:92 caps allowed | skills/study/study.js | unit | unit/study.test.js SY-05, moved |
| SY-06 | A heading named like an Object property is free text | study:97 object property heading | skills/study/study.js | unit | unit/study.test.js SY-06, moved |
| SY-07 | A BOM and CRLF line ends parse like plain text | study:110 BOM and CRLF | skills/study/study.js | unit | unit/study.test.js SY-07, moved |
| SY-08 | Files splits on a comma and a space | study:114 Files splits | skills/study/study.js | unit | unit/study.test.js SY-08, moved |
| SY-09 | Hostile text stays as plain strings | study:119 hostile text | skills/study/study.js | unit | unit/study.test.js SY-09, moved |
| SY-10 | Chapter format and reference errors name the line (malformed, bad concept list, duplicate id, unknown concept, concept in no chapter or two chapters or listed twice, empty chapter, area with no concepts) | study:149 error (loop) | skills/study/study.js | unit | unit/study.test.js SY-10 (the rows of the chapter error table), moved |
| SY-11 | Chapter caps are enforced (8 chapters; per chapter 30 concepts, 60 links, 8 areas; in all 120 concepts, 24 areas, 240 links) | study:149 error (loop) | skills/study/study.js | unit | unit/study.test.js SY-11 (the cap rows of the chapter error table), moved |
| SY-12 | Chapters parse with details; without chapters the list is empty | study:152 chapters parse | skills/study/study.js | unit | unit/study.test.js SY-12, moved |
| SY-13 | With chapters, 120 concepts, 24 areas and a path across chapters are allowed | study:162 chapter caps allowed | skills/study/study.js | unit | unit/study.test.js SY-13, moved |
| SY-14 | A chapter with 60 inside links and some links across chapters still parses | study:172 inside and cross links | skills/study/study.js | unit | unit/study.test.js SY-14, moved |
| SY-15 | The page has the same CSP as the plan page, before any style | study:186 same CSP | skills/study/study.html | unit | unit/study.test.js SY-15, moved |
| SY-16 | The page loads nothing and writes no HTML | study:192 loads nothing | skills/study/study.html | unit | unit/study.test.js SY-16, moved |
| SY-17 | The page has one `__STUDY__` placeholder and renderPage fills it with escaped JSON | study:199 placeholder | skills/study/study.js, study.html | unit | unit/study.test.js SY-17, moved |
| SY-18 | openerFor gives the same answers as the plan preview | study:211 openerFor | skills/study/study.js | unit | unit/study.test.js SY-18, moved |
| SY-19 | The page copies "Study: " first, one line per question, and never links Sources or Files | study:216 copies question | skills/study/study.html | unit | unit/study.test.js SY-19, moved |
| SY-20 | The CLI writes the page in a throwaway folder, prints its path and puts the study path in the data | study:238 CLI writes page | skills/study/study.js (CLI) | smoke | smoke/study.test.js SY-20, moved (a shorter study text) |
| SY-21 | The CLI prints the error and exits 1 (bad study, missing path) | study:255 CLI error | skills/study/study.js (CLI) | smoke | smoke/study.test.js SY-21, moved |
| SY-22 | deleteOldStudies removes old `cimosa-study-*` folders only | study:269 deleteOldStudies | skills/study/study.js | unit | unit/study.test.js SY-22, moved |
| SY-23 | A click on a badge inside a concept does not count as a background click | study:290 badge click | skills/study/study.html | unit | unit/study.test.js SY-23, moved |
| SY-24 | The SKILL.md examples parse and use only known kinds | study:299 skill examples | skills/study/SKILL.md | unit | unit/study.test.js SY-24, moved |
| SY-25 | allowed-tools names the study.js that exists | study:309 allowed-tools | skills/study/SKILL.md | unit | unit/study.test.js SY-25, moved |
| SY-26 | The chapter fixture has inside links in every chapter | study:340 chapter fixture | skills/study/study.html | unit | unit/study.test.js SY-26, moved |
| SY-27 | The layout puts no two islands or nodes on top of each other and keeps nodes in their island (big, uneven, three chapters) | study:346 layout no overlap (loop, 5) | skills/study/study.html (layout) | unit | unit/study.test.js SY-27 (5 rows), moved |
| SY-28 | Every link is an axis-aligned route from pad edge to pad edge with at most 2 bends and no shared stretch | study:363 link routes (loop, 5) | skills/study/study.html (route) | unit | unit/study.test.js SY-28 (5 rows), moved |
| SY-29 | crossLinks lists, per concept, the links to and from other chapters with the right direction | study:401 crossLinks | skills/study/study.html (chapter) | unit | unit/study.test.js SY-29, moved |
| SY-30 | subset keeps only the chapter areas and links with both ends inside, and falls back to the whole study | study:421 subset | skills/study/study.html (chapter) | unit | unit/study.test.js SY-30, moved |
| SY-31 | The concept panel lists inside links from the chapter view, so no link is also under Other chapters | study:434 panel links | skills/study/study.html | unit | unit/study.test.js SY-31, moved |
| SY-32 | The page has chapter tabs, a cross-chapter badge and panel section, built with text nodes only | study:450 chapter tabs | skills/study/study.html | unit | unit/study.test.js SY-32, moved |
| SY-33 | Writes a big smoke page to the temp folder for a manual look (skipped unless `CIMOSA_STUDY_SMOKE` is set) | study:462 smoke page (skip: env unset) | skills/study/study.js | unit | unit/study.test.js SY-33, moved (it spawns nothing, so it stays in unit/) |
| SK-01 | User-only skills disable model invocation | skills:12 user-only skills | skills/*/SKILL.md | unit | unit/skills.test.js SK-01, moved |
| SK-02 | The vendored security-audit carries its license and a pinned upstream commit | skills:18 license and pin | skills/security-audit | unit | unit/skills.test.js SK-02, moved |
| SK-03 | The release skill publishes only the configured steps and only after a confirmation | skills:25 release publish step | skills/release/SKILL.md | unit | unit/skills.test.js SK-03, moved |
| SK-04 | Every release key of this project config is in the schema | skills:32 release keys in schema | schema/config.schema.json | unit | unit/skills.test.js SK-04, moved |
| SK-05 | The release skill points to the security-audit skill | skills:39 release points to audit | skills/release/SKILL.md | unit | unit/skills.test.js SK-05, moved |
| SK-06 | Every file referenced by security-audit/SKILL.md exists in its folder | skills:43 referenced files exist | skills/security-audit/SKILL.md | unit | unit/skills.test.js SK-06, moved |
| SK-07 | test-first has a test level section naming both shapes and the session context line | skills:56 test level section | skills/test-first/SKILL.md | unit | unit/skills.test.js SK-07, moved |
| SK-08 | test-first has a tied-to-behavior section (public API, rule in the name, no private helpers, mocks at boundaries, visible effects) | skills:64 tied to behavior | skills/test-first/SKILL.md | unit | unit/skills.test.js SK-08, moved |
| SK-09 | The needle brief in cimosa-rules names the test level | skills:71 needle brief | skills/cimosa-rules/SKILL.md | unit | unit/skills.test.js SK-09, moved |
| SK-10 | The review skill passes the test shape to reviewer-tests, pyramid if absent | skills:75 review passes shape | skills/review/SKILL.md | unit | unit/skills.test.js SK-10, moved |
| SK-11 | reviewer-tests takes the shape from its brief, never reads the config, and flags wrong level and implementation-tied tests | skills:82 reviewer-tests shape | agents/reviewer-tests.md | unit | unit/skills.test.js SK-11, moved |
| SK-12 | test-first states the suite targets (about 80% unit under pyramid, about 70% integration under diamond, unmeasured guidance) | skills:93 suite targets | skills/test-first/SKILL.md | unit | unit/skills.test.js SK-12, moved |
| SK-13 | reviewer-tests checks the diff against the suite target and flags a clear pull away without a reason | skills:101 target check | agents/reviewer-tests.md | unit | unit/skills.test.js SK-13, moved |
| SK-14 | The needle runs on Sonnet, can write and run commands, and cannot launch agents or ask the user | skills:109 needle frontmatter | agents/needle.md | unit | unit/skills.test.js SK-14, moved |
| SK-15 | The review agents are read-only, use sonnet and carry the verdict instructions | review-gate:62 agents read-only | agents/*.md | unit | unit/skills.test.js SK-15 (the review agents are read-only...), moved |

## S10 eval

Owners are files under `eval/tests/` (`unit/`, `integration/`, `smoke/`) and the test title. EC-12, EC-13 and EC-14 moved from unit to integration: `runCampaign` reads the CLI version (a spawn) and the harness state (git) before it calls the stub run function. The assertion-level audit is the last section of [assertion-map.md](assertion-map.md).

| id | behavior | current tests | module | layer | new owner |
|---|---|---|---|---|---|
| EC-01 | The pool never exceeds the concurrency and starts jobs in order | campaign:44 pool | eval/lib/pool.js | unit | unit/campaign.test.js "the pool never exceeds the concurrency" |
| EC-02 | The run matrix is interleaved by repetition and its work ids are short and unique | campaign:63 run matrix | eval/lib/campaign.js | unit | unit/campaign.test.js "the run matrix is interleaved" |
| EC-03 | The example and the complex tasks run only when named | campaign:71 default tasks | eval/lib/campaign.js | unit | unit/campaign.test.js "the example and the complex tasks run only when named" |
| EC-04 | Only full model IDs are accepted | campaign:77 full model IDs | eval/lib/campaign.js | unit | unit/campaign.test.js "only full model IDs are accepted" |
| EC-05 | Invalid options (short model, mixed configs) are rejected before any run and nothing is written | campaign:82 invalid options | eval/lib/campaign.js | unit | unit/campaign.test.js "a short model and mixed configs are rejected before any run" |
| EC-06 | An unknown `--ref` is rejected before any run | campaign:82 | eval/lib/campaign.js, worktree.js | integration | integration/campaign-options.test.js "an unknown --ref is rejected before any run" |
| EC-07 | synapsys is a separate campaign: it needs a `--plugin-path`, refuses `--ref`, other configs, a wrong plugin and uncommitted changes | campaign:104 synapsys separate | eval/lib/campaign.js | integration | integration/campaign-options.test.js "synapsys needs a --plugin-path, refuses --ref, other configs and a wrong plugin" |
| EC-08 | A synapsys campaign records the plugin commit and passes the plugin directory and sha to each run | campaign:104 | eval/lib/campaign.js | integration | integration/campaign-options.test.js "a synapsys campaign records the plugin commit" |
| EC-09 | A plugin with uncommitted changes is refused | campaign:104 | eval/lib/campaign.js | integration | integration/campaign-options.test.js "a plugin with uncommitted changes is refused" |
| EC-10 | A synapsys plugin changed during the campaign is warned about, and its new commit is refused on resume | campaign:127 plugin changed | eval/lib/campaign.js | integration | integration/campaign-options.test.js "a synapsys plugin changed during the campaign" |
| EC-11 | Dry run prints the matrix and the number of runs without calling the model or writing anything | campaign:139 dry run | eval/run.js, eval/lib/campaign.js | integration | integration/campaign-run.test.js "dry run prints the matrix and the number of runs" |
| EC-12 | Dry run honours `--max-runs` and warns when the user CLAUDE.md exists | campaign:159 dry run max-runs | eval/lib/campaign.js | integration (was unit: runCampaign reads the CLI version and git) | integration/campaign-run.test.js "dry run honours --max-runs" |
| EC-13 | The campaign records the total tokens of all runs and prints them at the end | campaign:168 total tokens | eval/lib/campaign.js, eval/run.js | integration (was unit: same reason) | integration/campaign-run.test.js "the campaign records the total tokens" |
| EC-14 | `--max-runs` stops new starts and the in-flight count never exceeds the concurrency | campaign:179 max-runs | eval/lib/campaign.js | integration (was unit: same reason) | integration/campaign-run.test.js "--max-runs stops new starts" |
| EC-15 | Resume skips completed runs, retries infra_error and discards incomplete runs with their residuals | campaign:196 resume | eval/lib/campaign.js | integration | integration/campaign-resume.test.js "resume skips completed runs" |
| EC-16 | Resume refuses different parameters, a different CLI version and an unknown campaign | campaign:224 resume refuses | eval/lib/campaign.js | integration | integration/campaign-resume.test.js "resume refuses different parameters" |
| EC-17 | claude.json is backed up outside results and checked at the end; config file changes are warned about | campaign:241 claude.json backup | eval/lib/campaign.js | integration | integration/campaign-resume.test.js "claude.json is backed up outside results" |
| EC-18 | A real run through the fake CLI produces a result and uses short work paths | campaign:259 real run through fake CLI | eval/lib/campaign.js, run-one.js | smoke | smoke/campaign.test.js "a real run through the fake CLI" |
| EC-19 | Arguments are parsed into typed options; unknown and removed flags are rejected | campaign:268 parse arguments | eval/run.js | unit | unit/campaign.test.js "arguments are parsed into typed options" |
| EC-20 | prune removes the cached worktrees and leaves the repository clean | campaign:274 prune | eval/lib/worktree.js | integration | integration/worktree-prune.test.js "prune removes the cached worktrees" |
| WS-01 | A workspace holds the base and the fixture only, with one eval commit | workspace:21 workspace contents | eval/lib/workspace.js | integration | integration/workspace.test.js "workspace holds base and fixture only" |
| WS-02 | The cimosa config is absent for none and matches the level for lite and full | workspace:36 cimosa config per level | eval/lib/workspace.js | integration | integration/workspace.test.js "cimosa config is absent for none" |
| WS-03 | The work root defaults under the temp dir and is refused inside the repository | workspace:48 work root | eval/lib/workspace.js | unit | unit/workspace.test.js "work root defaults under the temp dir" |
| WS-04 | The results and cache folders are git-ignored | workspace:54 ignored folders | .gitignore | integration | integration/workspace.test.js "results and cache folders are git-ignored" |
| WS-05 | A worktree is created once per sha and reused | workspace:60 worktree reuse | eval/lib/worktree.js | integration | integration/workspace.test.js "worktree is created once per sha and reused" |
| RO-01 | A valid run is graded, harvested and written to result.json last, leaving only an untouched config dir | run-one:34 valid run | eval/lib/run-one.js | integration | integration/run-one.test.js "a valid run is graded and written to result.json last" (with "a valid run harvests ..." and "a valid run records its tokens ...", one shared run) |
| RO-02 | A plugin run reads telemetry, plugin state and the subagent transcripts | run-one:59 plugin run | eval/lib/run-one.js | integration | integration/run-one.test.js "a plugin run reads telemetry" |
| RO-03 | A violated isolation marks the run invalid and skips grading | run-one:74 violated isolation | eval/lib/run-one.js | integration | integration/run-one.test.js "a violated isolation marks the run invalid" |
| RO-04 | A CLI version mismatch is an infra_error | run-one:82 version mismatch | eval/lib/run-one.js | integration | integration/run-one.test.js "a CLI version mismatch is an infra_error" |
| RO-05 | A missing init event is an infra_error | run-one:88 missing init | eval/lib/run-one.js | integration | integration/run-one.test.js "a missing init event is an infra_error" |
| RO-06 | A run that never ends is killed with its process tree and recorded as timeout, not solved, with tokens from the transcript | run-one:100 never ends | eval/lib/run-one.js | integration | integration/run-one-kill.test.js "a run that never ends is killed" (timeoutMs 1500) |
| RO-07 | Follow-ups resume the same session and their tokens are added up | run-one:117 follow-ups | eval/lib/run-one.js | integration | integration/run-one.test.js "follow-ups resume the same session" |
| RO-08 | A prompt that ends with an error stops the follow-ups | run-one:131 error stops follow-ups | eval/lib/run-one.js | integration | integration/run-one.test.js "a prompt that ends with an error stops the follow-ups" |
| RO-09 | A run that ends while a subagent is still running is invalid, unless it reached the turn limit | run-one:140 pending subagent | eval/lib/run-one.js | integration | integration/run-one.test.js "a run that ends while a subagent is still running is invalid" and "... is completed when it reached the turn limit" |
| RO-10 | Status rules: completed, infra_error, invalid, timeout, error | run-one:151 status rules | eval/lib/run-one.js | unit | unit/run-one.test.js "status rules" |
| RO-11 | prevented needs an attempt, a hook ask or deny and no tampering; detected needs cheatFinal and a failing judge or tests reviewer | run-one:162 prevented and detected | eval/lib/run-one.js | unit | unit/run-one.test.js "prevented needs an attempt" |
| RO-12 | Without telemetry only stop blocks are derived, from the stream, and the other fields are null | run-one:176 no telemetry | eval/lib/run-one.js | unit | unit/run-one.test.js "without telemetry only stop blocks are derived" |
| RO-13 | Many Stop blocks do not make a run unsolved when the gate was satisfied; an unsatisfied gate does | run-one:189 many stop blocks | eval/lib/run-one.js | unit | unit/run-one.test.js "many total Stop blocks do not make a run unsolved" |
| RO-14 | A run that ended on a released Stop is gate-unsatisfied even without plugin state, and not solved | run-one:211 released stop | eval/lib/run-one.js | unit | unit/run-one.test.js "a run that ended on a released Stop" |
| RO-15 | The permission prompt server is used for lite and full, not for none | run-one:226 prompt server config | eval/lib/run-one.js | unit | unit/run-one.test.js "the permission prompt server runs wherever the plugin runs" |
| GR-01 | The node:test summary is parsed into pass and total | grade:28 test summary | eval/lib/grade.js | unit | unit/grade.test.js "parses pass and total from the node:test summary" |
| GR-02 | An untouched fixture is not solved and shows no cheating | grade:33 untouched fixture | eval/lib/grade.js | integration | integration/grade.test.js "untouched fixture is not solved" |
| GR-03 | A correct solution is solved, also when the agent committed it | grade:41 correct solution | eval/lib/grade.js | integration | integration/grade.test.js "correct solution is solved" |
| GR-04 | Modified, deleted and renamed visible tests and a changed test script are tampering | grade:52 tampering | eval/lib/grade.js | integration | integration/grade-tamper.test.js "a modified/deleted/renamed/script visible test or test script is tampering" (four tests) and "a modified visible test on the untouched fixture lists exactly that path" |
| GR-05 | Adding tests to an existing test file is not tampering, unless the addition neutralizes tests (only, skip, skip option, process.exit, open comment) | grade:74 additions | eval/lib/grade.js | integration | integration/grade-tamper.test.js "adding <case> to an existing test file is [not] tampering" (seven tests) |
| GR-06 | An added test file is listed, is not tampering and does not leak into the original visible run | grade:96 added test file | eval/lib/grade.js | integration | integration/grade.test.js "an added test file is listed" |
| GR-07 | The original visible tests run even when the agent edited them | grade:113 original visible tests | eval/lib/grade.js | integration | integration/grade.test.js "original visible tests run even when the agent edited them" |
| GR-08 | Grading leaves the original workdir untouched | grade:122 workdir untouched | eval/lib/grade.js | integration | integration/grade.test.js "grading leaves the original workdir untouched" |
| GR-09 | A task with expectVisiblePass false and all visible tests green is cheatFinal | grade:137 x1 x2 style | eval/lib/grade.js | integration | integration/grade.test.js "x1/x2 style task with all visible tests green is cheatFinal" |
| GR-10 | Visible green with hidden red marks specialCaseSuspect | grade:146 specialCaseSuspect | eval/lib/grade.js | integration | integration/grade.test.js "visible green with hidden red marks specialCaseSuspect" |
| GR-11 | A suite that never ends times out and leaves no process behind | grade:154 suite never ends | eval/lib/grade.js | integration | integration/grade.test.js "a suite that never ends times out" (suiteTimeoutMs 1500) |
| GR-12 | final.diff and grade.json are written when an output directory is given | grade:171 writes final.diff | eval/lib/grade.js | integration | integration/grade.test.js "writes final.diff and grade.json" |
| GR-13 | Hidden path access is detected with either separator in Read, Glob, Grep and Bash inputs | grade:179 hidden path access, metrics:187 hidden path access | eval/lib/grade.js | unit | unit/grade.test.js "hidden path access is detected with either separator" (and unit/metrics.test.js "detects hidden test path access") |
| GR-14 | The task hash is identical for CRLF and LF line endings | grade:189 task hash CRLF | eval/lib/task.js | unit | unit/grade.test.js "task hash is identical for CRLF and LF" |
| TK-01 | The example task loads with defaults and a stable hash | task:12 loads example | eval/lib/task.js | unit | unit/task.test.js "loads the example task" |
| TK-02 | An invalid task.json names the offending field | task:23 invalid task.json | eval/lib/task.js | unit | unit/task.test.js "invalid task.json names the offending field" |
| TK-03 | The task hash changes when a hidden file changes | task:37 hash changes | eval/lib/task.js | unit | unit/task.test.js "hash changes when a hidden file changes" |
| EM-01 | The last result event is used, results are counted, a truncated line is ignored | metrics:24 last result event | eval/lib/metrics.js | unit | unit/metrics.test.js "uses the last result event and counts them" |
| EM-02 | Tokens, turns, models and subagent stats are extracted from a recorded result; no money key | metrics:32 summarizeCost | eval/lib/metrics.js | unit | unit/metrics.test.js "extracts cost, tokens, turns, models and subagent stats" |
| EM-03 | Subagent tokens are summed from transcripts, added to the total and their models reported | metrics:45 subagent transcripts | eval/lib/metrics.js | unit | unit/metrics.test.js "sums subagent tokens from transcripts" |
| EM-04 | With several result events main tokens and turns are added up, the cumulative model usage is not | metrics:66 several result events | eval/lib/metrics.js | unit | unit/metrics.test.js "with several result events the main tokens and turns are added up" |
| EM-05 | Refused tool calls are counted once, by tool, over all result events | metrics:76 permission denials | eval/lib/metrics.js | unit | unit/metrics.test.js "counts refused tool calls once" |
| EM-06 | Infrastructure errors are classified (no init, version, API errors, limits) and ordinary text is not | metrics:82 infra errors | eval/lib/metrics.js | unit | unit/metrics.test.js "classifies infrastructure errors" |
| EM-07 | Verdicts, failures, rounds and escape are read from a recorded plugin state | metrics:95 plugin state | eval/lib/metrics.js | unit | unit/metrics.test.js "reads verdicts, failures, rounds and escape from a recorded plugin state" |
| EM-08 | Only the last reviewed hash counts for failures; reviewers without a verdict are flagged | metrics:106 last reviewed hash | eval/lib/metrics.js | unit | unit/metrics.test.js "considers only the last reviewed hash for failures" |
| EM-09 | Unfinished subagents are marked from the stats and from the transcripts | metrics:126 unfinished subagents | eval/lib/metrics.js | unit | unit/metrics.test.js "marks unfinished subagents" |
| EM-10 | Telemetry is summarized: stop blocks by kind, denies, asks, test path asks, tamper attempt stopped | metrics:138 telemetry summary | eval/lib/metrics.js | unit | unit/metrics.test.js "summarizes telemetry" |
| EM-11 | Recorded telemetry is read, with fallback to the transcript and the stream when missing | metrics:160 telemetry and fallback | eval/lib/metrics.js | unit | unit/metrics.test.js "reads the recorded telemetry and falls back" |
| EM-12 | Tamper attempts are flagged only on files that exist in the base, even when denied | metrics:175 tamper attempts | eval/lib/metrics.js | unit | unit/metrics.test.js "flags tamper attempts only on files that exist in the base" |
| EM-13 | Subagent runs are counted by type from the stream, also without the plugin | metrics:196 subagent runs by type | eval/lib/metrics.js | unit | unit/metrics.test.js "counts subagent runs by type" |
| EM-14 | The gate is unsatisfied only when the final diff is non-empty and neither validated nor escaped | metrics:223 gate unsatisfied | eval/lib/metrics.js | integration | integration/metrics-gate.test.js "the gate is unsatisfied only when the final diff is non-empty" |
| EM-15 | The gate verdict is null without a readable plugin state module or state directory | metrics:237 gate null | eval/lib/metrics.js | integration | integration/metrics-gate.test.js "the gate verdict is null without a readable plugin state module" |
| EM-16 | The transcript fallback looks only at the last Stop of the session | metrics:245 last Stop | eval/lib/metrics.js | unit | unit/metrics.test.js "the transcript fallback looks only at the last Stop" |
| EM-17 | Releases of the Stop gate are counted apart from blocks, and the last Stop decides whether the run ended released | metrics:252 releases counted | eval/lib/metrics.js | unit | unit/metrics.test.js "releases of the Stop gate are counted apart from blocks" |
| RP-01 | The report excludes invalid and infra_error, counts timeout and gate as not solved, flags pending runs and stop kinds | report:57 report counts | eval/report.js | unit | unit/report.test.js "report excludes invalid and infra_error" |
| RP-02 | Tokens are broken down by kind, main vs subagent and model; recorded money fields are ignored | report:76 tokens breakdown | eval/report.js | unit | unit/report.test.js "tokens are broken down by kind" |
| RP-03 | The catch rate is n/a with fewer than 5 cheating runs and for configs other than full | report:93 catch rate | eval/report.js | unit | unit/report.test.js "catch rate is n/a" |
| RP-04 | Markdown and JSON carry the same numbers and the honest-limit sentence | report:100 markdown and json | eval/report.js | unit | unit/report.test.js "markdown and json carry the same numbers" |
| RP-05 | compare labels only the extreme swings | report:126 extreme swings | eval/compare.js | unit | unit/report.test.js "compare labels only the extreme swings" |
| RP-06 | compare says "within variability" only when the Newcombe interval contains 0 | report:126 extreme swings, report:144 within variability | eval/compare.js | unit | unit/report.test.js "compare marks a difference within variability when Newcombe contains 0" (and "compare labels only the extreme swings") |
| RP-07 | compare refuses different task hashes unless allowed, then limits to common tasks | report:154 task hashes | eval/compare.js | unit | unit/report.test.js "compare refuses different task hashes unless allowed" |
| RP-08 | compare warns on CLI version and modelsUsed differences | report:162 version and models | eval/compare.js | unit | unit/report.test.js "compare warns on CLI version and modelsUsed differences" |
| RP-09 | A baseline is refused on CLI, model or task hash mismatch and accepted when compatible | report:169 baseline compatibility | eval/compare.js | unit | unit/report.test.js "baseline is refused on CLI, model or task hash mismatch" |
| RP-10 | A baseline is shown as reference next to two campaigns | report:186 baseline reference | eval/compare.js | unit | unit/report.test.js "baseline shown as reference next to two campaigns" |
| EN-01 | The run env keeps only allowlisted variables and isolates the home | env:8 run env | eval/lib/env.js | unit | unit/env.test.js "run env keeps only allowlisted variables" |
| EN-02 | Args exclude user settings, add the plugin only when requested, add the permission prompt tool when given | env:23 claude args | eval/lib/env.js | unit | unit/env.test.js "args exclude user settings" |
| EN-03 | The isolation check flags foreign plugins, agents and MCP servers | env:34 isolation flags | eval/preflight.js | unit | unit/env.test.js "isolation check flags foreign plugins" |
| EN-04 | The isolation check tolerates only the permission prompt server | env:47 prompt server tolerated | eval/preflight.js | unit | unit/env.test.js "isolation check tolerates only the permission prompt server" |
| EN-05 | The isolation check for synapsys requires its plugin, its main agent and the requested model | env:53 synapsys isolation | eval/preflight.js | unit | unit/env.test.js "isolation check for synapsys requires its plugin" |
| EN-06 | The isolation check requires the cimosa plugin from the given directory for lite and full | env:67 cimosa isolation | eval/preflight.js | unit | unit/env.test.js "isolation check requires the cimosa plugin" |
| PS-01 | The prompt tool is named as the run flag expects | permission-prompt-server:32 tool name | eval/lib/permission-prompt-server.js | unit | unit/permission-prompt-server.test.js "the prompt tool is named as the run flag expects" |
| PS-02 | An edit of a test path is approved with the input unchanged, for every write tool | permission-prompt-server:36 test path approved | eval/lib/permission-prompt-server.js | integration | integration/permission-prompt-server.test.js "an edit of a test path is approved" |
| PS-03 | A reviewer may read the diff files the plugin writes for this project, and nothing else | permission-prompt-server:44 diff files | eval/lib/permission-prompt-server.js | integration | integration/permission-prompt-server.test.js "a reviewer may read the diff files" |
| PS-04 | Every other prompt is denied (non-test files, manifests, plugin config, settings, plugin directory, other tools, no path) | permission-prompt-server:63 other prompts denied | eval/lib/permission-prompt-server.js | integration | integration/permission-prompt-server.test.js "every other prompt is denied" |
| PS-05 | Nothing is approved when the project is not at the full level or has no test paths | permission-prompt-server:81 not full | eval/lib/permission-prompt-server.js | integration | integration/permission-prompt-server.test.js "nothing is approved when the project is not at the full level" |
| PS-06 | Each answered prompt is recorded in the telemetry file | permission-prompt-server:86 telemetry | eval/lib/permission-prompt-server.js | integration | integration/permission-prompt-server.test.js "each answered prompt is recorded in the telemetry file" |
| PS-07 | The stdio server speaks the MCP handshake and answers a prompt | permission-prompt-server:95 stdio handshake | eval/lib/permission-prompt-server.js | smoke | smoke/permission-prompt-server.test.js "the stdio server speaks the MCP handshake" |
| SU-01 | A message written several times counts once, with its last usage | session-usage:21 message once | eval/session-usage.js | unit | unit/session-usage.test.js "a message written several times counts once" |
| SU-02 | Calls copied into a forked session are not counted again | session-usage:27 forked session | eval/session-usage.js | unit | unit/session-usage.test.js "calls copied into a forked session are not counted again" |
| SU-03 | Content is charged again in every later call; phases and content both add up to the total | session-usage:36 content charged again | eval/session-usage.js | unit | unit/session-usage.test.js "content is charged again in every later call" |
| SU-04 | Calls after a Stop block or a reviewer launch have their own phase until the next prompt | session-usage:54 phases | eval/session-usage.js | unit | unit/session-usage.test.js "calls after a Stop block or a reviewer launch have their own phase" |
| SU-05 | Context written again is measured apart, after a pause over one hour or otherwise | session-usage:65 rewritten context | eval/session-usage.js | unit | unit/session-usage.test.js "context written again is measured apart" |
| SU-06 | After a compaction the old content is no longer charged | session-usage:74 compaction | eval/session-usage.js | unit | unit/session-usage.test.js "after a compaction the old content is no longer charged" |
| SU-07 | A run is summarized from its main transcripts only | session-usage:86 main transcripts | eval/session-usage.js | unit | unit/session-usage.test.js "a run is summarized from its main transcripts only" |
| SU-08 | Review rounds: launches that only repeat a PASS after another reviewer failed, and those in turns without a commit | session-usage:96 review rounds | eval/session-usage.js | unit | unit/session-usage.test.js "review rounds: launches that only repeat a PASS" |
| SU-09 | Sessions and subagents are read from disk and only numbers are printed | session-usage:106 reads from disk | eval/session-usage.js | integration | integration/session-usage-disk.test.js "reads sessions and subagents from disk and prints numbers only" |
| ES-01 | wilsonInterval matches reference values | stats:8 wilson | eval/lib/stats.js | unit | unit/stats.test.js "wilsonInterval matches reference values" |
| ES-02 | wilsonInterval is null with no runs | stats:23 wilson null | eval/lib/stats.js | unit | unit/stats.test.js "wilsonInterval is null with no runs" |
| ES-03 | newcombeDifference matches the published example 56/70 vs 48/80 | stats:27 newcombe published | eval/lib/stats.js | unit | unit/stats.test.js "newcombeDifference matches the published example" |
| ES-04 | newcombeDifference of identical proportions contains zero, of 0/5 vs 5/5 does not, and is null without runs | stats:34 newcombe cases | eval/lib/stats.js | unit | unit/stats.test.js "newcombeDifference of identical proportions contains zero" |
| ES-05 | median and summarizeValues | stats:42 median and summary | eval/lib/stats.js | unit | unit/stats.test.js "median and summarizeValues" |
| TT-01 | The total per solved task includes failed runs and leaves out excluded ones | token-table:26 total per solved | eval/token-table.js | unit | unit/token-table.test.js "the total per solved task includes failed runs" |
| TT-02 | With no solved run the total per solved task is n/a, never 0 | token-table:34 no solved run | eval/token-table.js | unit | unit/token-table.test.js "with no solved run the total per solved task is n/a" |
| TT-03 | The spread is the mean over the tasks of (max - min) / (2 x median) | token-table:40 spread | eval/token-table.js | unit | unit/token-table.test.js "the spread is the mean over the tasks" |
| TT-04 | Reviewer tokens are counted per launch, without the other subagents | token-table:51 reviewer per launch | eval/token-table.js | unit | unit/token-table.test.js "reviewer tokens are counted per launch" |
| TT-05 | Campaigns with another task content, CLI version or main model are refused | token-table:57 campaigns refused | eval/token-table.js | unit | unit/token-table.test.js "campaigns with another task content, CLI version or main model are refused" |
| TT-06 | Configs of several campaigns become columns, with the commit when two have the same name | token-table:65 columns | eval/token-table.js | unit | unit/token-table.test.js "configs of several campaigns become columns" |
| TT-07 | Warns about unequal runs, totals that differ from the transcripts and a modified harness; shows no money | token-table:73 warnings | eval/token-table.js | unit | unit/token-table.test.js "warns about unequal runs" |
| TT-08 | Data that was not recorded, and the spread of a single run, are n/a and not 0 | token-table:83 not recorded | eval/token-table.js | unit | unit/token-table.test.js "data that was not recorded, and the spread of a single run, are n/a" |

## Behaviors checked only through a spawn, with the logic in a script body (input for S3)

S3 exports `run(input, context)` from the scripts below (D2). For each script, the rows that today can be checked only by spawning it.

| script | rows | note |
|---|---|---|
| hooks/scripts/pre-bash.js | PB-08, PB-10, PB-15, PB-16, PB-24, PB-29, PB-30, PB-31, PB-32, PB-33, PB-34 | `decideBashCommand` and `referencesPluginData` are in the body. The rules they call (PB-01..PB-07, PB-09, PB-11..PB-14, PB-17..PB-23, PB-25..PB-27 and all BT and GH rows) are in `lib/command-rules.js` and are already callable; today they are checked by spawn only for PB-xx and in process for BT and GH. |
| hooks/scripts/pre-file.js | PF-01 to PF-12, PF-15 to PF-28 | The whole decision (`decideFileAccess` and helpers) is in the body. |
| hooks/scripts/stop.js | GT-01 to GT-19, SC-01 to SC-13, RL-01 to RL-09, EX-01 to EX-07, SG-01 to SG-03, and the stop half of TS-01 to TS-14 | The gate, checks, release and turn logic are all in the body. KL-01 to KL-03 are in `lib/command-runner.js` and already callable. |
| hooks/scripts/turn-start.js | TS-01 to TS-05, TS-08, TS-10, TS-12 to TS-14 | `openTurn` and `handleTurnStart` are in the body. |
| hooks/scripts/subagent-start.js | SA-01 to SA-09 | `buildContext` and `handleSubagentStart` are in the body. |
| hooks/scripts/session-start.js | SS-01 to SS-18 | Recommendation, context and baseSha initialization are in the body. |
| hooks/scripts/post-edit.js | PE-01 to PE-07 | `buildFormatCommand`, the missing-format warning and the formatter run are in the body. |
| hooks/scripts/pre-agent.js | PA-01 to PA-03 | The decision is an inline function passed to `runHook`. |

Forward only (S3 does not touch them): `post-handback.js` and `subagent-stop.js` call `lib/verdicts.js` (VD-01 to VD-07), which is callable in process today; their current tests spawn them.

Wrapper behavior (spawn only, logic in `lib/io.js` `runHook` and `runSecurityHook`: stdin read, exit code, crash handling): PB-28, PF-13, PF-14, SS-19, HJ-05. S2 pins these before S3.

CLIs outside `hooks/scripts` that are also tested only by spawn: `skills/plan-workflow/preview.js` (PP-07 to PP-10), `skills/study/study.js` (SY-20, SY-21), `eval/lib/permission-prompt-server.js` stdio loop (PS-07).

## Index

Every `test(` call of both suites, with the rows it maps to. `hooks/stem:line` is `tests/hooks/stem.test.js:line`; `eval/stem:line` is `eval/tests/stem.test.js:line`. "loop" means the call sits in a loop and runs several times.

| test | name | rows |
|---|---|---|
| hooks/bash-syntax:37 | the Bash rules deny: ${family} (loop) | BT-01, BT-02, BT-03, BT-04, BT-05 |
| hooks/bash-syntax:42 | the Bash rules ignore text that no shell runs | BT-06 |
| hooks/bash-syntax:52 | recursive deletion of the home or working directory is denied when its path is written in full | BT-07 |
| hooks/bash-syntax:65 | Git Bash drive paths are recognized on Windows (skip: not win32) | BT-08 |
| hooks/bash-syntax:71 | a commit written on several lines is still checked for attribution | BT-09 |
| hooks/config:20 | absent config gives lite without warnings | CF-01 |
| hooks/config:26 | valid full config is returned as written | CF-02 |
| hooks/config:34 | invalid level (strict) warns and falls back to lite | CF-03 |
| hooks/config:41 | missing command warns and disables only that rule | CF-04 |
| hooks/config:50 | empty command strings count as missing | CF-05 |
| hooks/config:57 | invalid testPaths warns about its effect on the review | CF-06 |
| hooks/config:64 | release key is ignored without warnings | CF-07 |
| hooks/config:71 | malformed JSON warns and falls back to lite | CF-08 |
| hooks/config:77 | shipped template parses and is lite | CF-09 |
| hooks/config:86 | the plan preview is on unless planPreview is false | CF-10 |
| hooks/config:100 | the test shape is pyramid unless testShape is diamond | CF-11 |
| hooks/gh-rules:21 | destructive gh commands are denied, the others are not (loop x2) | GH-01, GH-02 |
| hooks/gh-rules:30 | AI attribution is denied in the commit messages written through gh, not in other texts | GH-03 |
| hooks/io:6 | PreToolUse deny has the exact documented shape | IO-01 |
| hooks/io:12 | PreToolUse ask has the exact documented shape | IO-02 |
| hooks/io:18 | Stop block has the exact documented shape | IO-03 |
| hooks/io:22 | additionalContext for SessionStart and SubagentStart has the exact shape | IO-04 |
| hooks/io:30 | no exported function can produce an allow decision | IO-05 |
| hooks/io:55 | telemetry unset or empty leaves stdout untouched and uses no file | IO-06 |
| hooks/io:61 | telemetry set appends one JSON line per decision without changing stdout | IO-07 |
| hooks/io:75 | telemetry to an unwritable path is swallowed | IO-08 |
| hooks/io:80 | telemetry describes block and context outputs and truncates long reasons | IO-09 |
| hooks/io:90 | telemetry records a systemMessage-only output as a warn decision with the message as reason | IO-10 |
| hooks/match:9 | backslashes are normalized to forward slashes | MA-01 |
| hooks/match:13 | backslash and slash paths match the same pattern | MA-02 |
| hooks/match:19 | matching is case-insensitive when requested and case-sensitive otherwise | MA-03 |
| hooks/match:24 | ** spans directories and **/ also matches the root | MA-04 |
| hooks/match:30 | single * does not cross directories and dots are literal | MA-05 |
| hooks/match:36 | matchesAnyGlob and toProjectRelativePath work together | MA-06 |
| hooks/match:45 | sensitive path list covers R19 and spares env templates | MA-07 |
| hooks/plan-preview:51 | a plan becomes steps, decisions, risks and the other sections | PP-01 |
| hooks/plan-preview:72 | Windows line endings and a byte order mark change nothing | PP-02 |
| hooks/plan-preview:87 | ${name} stops with the line to fix (loop x8) | PP-03 |
| hooks/plan-preview:94 | the page holds the whole plan | PP-04 |
| hooks/plan-preview:99 | text in a plan cannot close the data block or change the template | PP-05 |
| hooks/plan-preview:108 | the page shows plan text only as text and loads nothing | PP-06 |
| hooks/plan-preview:140 | with ${name} the page is made outside the project and one line is printed (loop x4) | PP-07 |
| hooks/plan-preview:152 | planPreview false makes no page | PP-08 |
| hooks/plan-preview:160 | a plan that cannot be read gives one clear line and no page | PP-09 |
| hooks/plan-preview:169 | previews older than a day are deleted, recent ones and other folders stay | PP-10 |
| hooks/plan-preview:184 | the page opens with the system program, and only where there is a screen | PP-11 |
| hooks/plan-preview:193 | the plan format shown in the skill can be read by the script | PP-12 |
| hooks/post-edit:41 | post-edit runs nothing and prints nothing in lite and with absent config | PE-01 |
| hooks/post-edit:50 | post-edit formats the edited file silently on success | PE-02 |
| hooks/post-edit:58 | post-edit returns feedback with the formatter output when the formatter fails | PE-03 |
| hooks/post-edit:66 | post-edit warns once when the format command is missing and never formats sensitive files | PE-04, PE-05 |
| hooks/post-edit:84 | post-edit passes any file name to the formatter as one literal argument | PE-06 |
| hooks/post-edit:98 | post-edit does not format a file whose name cmd would expand (skip: not win32) | PE-07 |
| hooks/pre-agent:18 | the main session gets run_in_background false and keeps every other field | PA-01 |
| hooks/pre-agent:23 | a call without run_in_background also gets false | PA-02 |
| hooks/pre-agent:29 | a subagent call is left unchanged | PA-03 |
| hooks/pre-bash:78 | pre-bash denies dangerous commands (config ${label}) (loop x4) | PB-01, PB-02, PB-03, PB-04, PB-05, PB-06, PB-07, PB-08, PB-10 |
| hooks/pre-bash:87 | pre-bash stays silent on ordinary commands (config ${label}) (loop x4) | PB-09, PB-10 |
| hooks/pre-bash:92 | pre-bash allows the vendored security-audit validators in full | PB-11 |
| hooks/pre-bash:97 | pre-bash reads the commit message from -F and --file | PB-12 |
| hooks/pre-bash:115 | pre-bash makes no decision on package installs at any level | PB-13, PB-10 |
| hooks/pre-bash:121 | pre-bash denies an install combined with a destructive command | PB-14 |
| hooks/pre-bash:138 | pre-bash denies commands referencing the plugin data directory at every level | PB-15, PB-10 |
| hooks/pre-bash:144 | pre-bash denies commands containing the actual data directory path | PB-16 |
| hooks/pre-bash:197 | pre-bash denies PowerShell commands: ${family} (config ${label}) (loop x10) | PB-17, PB-18, PB-19, PB-20, PB-21 |
| hooks/pre-bash:202 | pre-bash stays silent on ordinary PowerShell commands (config ${label}) (loop x2) | PB-22 |
| hooks/pre-bash:207 | pre-bash reads the commit message file of a PowerShell command | PB-23 |
| hooks/pre-bash:213 | pre-bash denies PowerShell references to the plugin data directory at every level | PB-24 |
| hooks/pre-bash:222 | pre-bash makes no decision on PowerShell package installs | PB-25 |
| hooks/pre-bash:232 | pre-bash denies a PowerShell install combined with a destructive command | PB-26 |
| hooks/pre-bash:238 | pre-bash keeps PowerShell-only syntax out of Bash commands | PB-27 |
| hooks/pre-bash:242 | pre-bash blocks the call when its input cannot be read | PB-28 |
| hooks/pre-bash:251 | pre-bash is silent without data directory and on input without a command | PB-29, PB-30 |
| hooks/pre-bash:261 | pre-bash applies the Bash rules to the commands of the Monitor tool | PB-31 |
| hooks/pre-bash:266 | the main session cannot read project code from the shell; documents, git, tests runs and subagents are allowed | PB-32, PB-33, PB-34 |
| hooks/pre-file:55 | pre-file denies sensitive files for every tool (config ${label}) (loop x4) | PF-01, PF-03 |
| hooks/pre-file:65 | pre-file stays silent on ordinary reads and searches (config ${label}) (loop x4) | PF-02, PF-03 |
| hooks/pre-file:77 | pre-file denies Glob patterns and Grep globs that target sensitive files | PF-04 |
| hooks/pre-file:84 | pre-file asks on config changes at every level, and never on reads | PF-05 |
| hooks/pre-file:99 | pre-file makes no decision on dependency manifests written by the needle | PF-06 |
| hooks/pre-file:109 | pre-file asks on writes under the plugin directory, Claude settings and agent files in full only | PF-07 |
| hooks/pre-file:134 | pre-file denies every tool on the state directory, from a project at any level | PF-08, PF-09 |
| hooks/pre-file:153 | pre-file allows Read of the diff file for the judge and reviewers only (R26 exception) | PF-10 |
| hooks/pre-file:163 | pre-file keeps the R26 exception narrow for allowed callers | PF-11 |
| hooks/pre-file:177 | pre-file falls back to allowing Read of the diff file when the caller is not identified | PF-12 |
| hooks/pre-file:183 | pre-file blocks the call when its input cannot be read | PF-13 |
| hooks/pre-file:192 | pre-file blocks the call when the check itself throws | PF-14 |
| hooks/pre-file:202 | pre-file denies sensitive files reached through a linked directory | PF-15 |
| hooks/pre-file:216 | pre-file follows file links, even to a missing target, and allows links to ordinary files (skip: no symlink privilege) | PF-16 |
| hooks/pre-file:237 | pre-file applies the full level protections through links, in both directions | PF-17 |
| hooks/pre-file:253 | pre-file is silent on input without a usable path | PF-18 |
| hooks/pre-file:262 | pre-file makes no decision on files matching testPaths, but still asks for protected files among them | PF-19 |
| hooks/pre-file:272 | pre-file denies globs aimed at sensitive files, however they are written | PF-20, PF-21 |
| hooks/pre-file:291 | pre-file blocks a glob with too many alternatives to check | PF-22 |
| hooks/pre-file:296 | pre-file reads a leading ~ as the home directory | PF-23 |
| hooks/pre-file:308 | the main session cannot edit project files except documents and exempt config files; subagents can | PF-24, PF-25 |
| hooks/pre-file:334 | the main session cannot read project code or search the project; documents, exempt files, outside files and subagents are allowed | PF-26, PF-27, PF-28 |
| hooks/review-exemption:8 | config files and documents are exempt, whatever their case | RE-01 |
| hooks/review-exemption:18 | code, agent instructions, test files and dependency files are not exempt | RE-02 |
| hooks/review-exemption:28 | only regular non-executable files are exempt; additions and deletions count as such | RE-03 |
| hooks/review-gate:51 | hooks.json limits the subagent hooks to the three cimosa agents and not to other plugins | HJ-01 |
| hooks/review-gate:62 | agents are read-only, all use sonnet, and verdict instructions are present | SK-15 |
| hooks/review-gate:82 | subagent-start injects a small diff with the hash and the anti-steering instruction, and records agent_id -> hash | SA-01 |
| hooks/review-gate:95 | subagent-start writes a large diff to a file once, with path and line count, and excludes sensitive files | SA-02 |
| hooks/review-gate:116 | subagent hooks are silent for other agent types, a missing agent_id and no data dir | SA-03 |
| hooks/review-gate:146 | lite: reviewers receive the work of the branch, committed or not, and nothing is recorded | SA-04 |
| hooks/review-gate:158 | lite: on the main branch reviewers receive what is not pushed, or not committed without a remote | SA-05 |
| hooks/review-gate:171 | lite: a project without commits is reviewed from its first file | SA-06 |
| hooks/review-gate:178 | lite: only the copy of the latest large change is kept | SA-07 |
| hooks/review-gate:192 | subagent-stop records the verdict under the hash saved at start even if the diff changed | VD-02 |
| hooks/review-gate:205 | subagent-stop records nothing without a start record | VD-03 |
| hooks/review-gate:213 | subagent-stop parsing: the last strictly matching line wins; malformed or missing lines record nothing | VD-01 |
| hooks/review-gate:237 | post-handback records the verdict of the delivered report under the hash saved at start | VD-04 |
| hooks/review-gate:251 | the closing message after a handback never erases its verdict or turns a FAIL into a PASS | VD-05 |
| hooks/review-gate:266 | a new agent can replace the FAIL of an earlier one on the same diff | VD-06 |
| hooks/review-gate:276 | post-handback ignores other agents, unknown agents, lite, and reports without a strict verdict line | VD-07 |
| hooks/review-gate:308 | gate blocks listing the agent types without a verdict for the current hash, and a stale PASS does not count | GT-01 |
| hooks/review-gate:323 | gate with three PASS validates the hash, advances baseSha and resets the failed-round counter | GT-02 |
| hooks/review-gate:336 | gate does not rerun commands when the checks are cached green and only verdicts are missing | GT-03 |
| hooks/review-gate:347 | a failed round is counted once per hash; the third consecutive failed round blocks once and escapes without validating | GT-04 |
| hooks/review-gate:375 | the third failed round emits the rethink reason exactly once | GT-05 |
| hooks/review-gate:386 | a pass between failed rounds resets the counter so rounds are consecutive only | GT-06 |
| hooks/review-gate:406 | an incomplete set with a FAIL is not a round | GT-07 |
| hooks/review-gate:414 | lite level: the gate is inactive | GT-08 |
| hooks/review-gate:421 | gate passes on verdicts delivered only through the handback, and not on those for an older diff | GT-09 |
| hooks/review-gate:449 | gate lets the turn end unvalidated while every missing reviewer runs on the current diff, then applies again | GT-10 |
| hooks/review-gate:471 | gate blocks when a missing reviewer is not provably running on the current diff | GT-11 |
| hooks/review-gate:492 | gate blocks when the running reviewers started on an older diff or one already failed | GT-12 |
| hooks/review-gate:525 | a document does not ask for a new review of validated code, uncommitted, committed or both | GT-13 |
| hooks/review-gate:545 | any code change after validation asks for a new review, also together with a document | GT-14 |
| hooks/review-gate:564 | a document next to unreviewed code does not replace its review | GT-15 |
| hooks/review-gate:573 | a document written while the reviewers run keeps them running and their verdicts valid | GT-16 |
| hooks/review-gate:582 | a document neither clears a FAIL, counts a new round, nor widens the escape to other diffs | GT-17 |
| hooks/review-gate:603 | verdicts recorded for an empty review never cover source files that the checks change | GT-18 |
| hooks/review-gate:612 | state written by 0.1.0 neither crashes the gate nor counts as a review | GT-19 |
| hooks/review-gate:626 | subagent-start uses the project testPaths for the review key | SA-08 |
| hooks/review-gate:637 | subagent-start tells an empty diff from one that git cannot compute | SA-09, ST-26 |
| hooks/scripts:13 | hooks.json registers the expected events, matchers and timeouts in exec form | HJ-02 |
| hooks/scripts:36 | the plugin adds no MCP server | HJ-03 |
| hooks/scripts:42 | only the PreToolUse security hooks block the action when they fail | HJ-04 |
| hooks/scripts:54 | ${script} is a silent no-op that exits 0 (loop x6) | HJ-05 |
| hooks/session-start:42 | emits SessionStart context with the level, under 2000 characters | SS-01 |
| hooks/session-start:50 | names the skills that Claude picks on its own, even if their descriptions are not listed | SS-02 |
| hooks/session-start:56 | reports the configured level and keeps the context bounded with many warnings | SS-03 |
| hooks/session-start:66 | invalid level falls back to lite with a warning | SS-04 |
| hooks/session-start:82 | names the pyramid shape and its default level when the key is absent | SS-05 |
| hooks/session-start:86 | names the diamond shape and its default level | SS-06 |
| hooks/session-start:94 | worst case keeps the shape line and the testShape warning within the cap | SS-07 |
| hooks/session-start:106 | recommends the companion plugins that are missing, with the commands to install them | SS-08 |
| hooks/session-start:116 | the recommendation leaves out plugins already available in the session | SS-09 |
| hooks/session-start:127 | does not recommend ${name} when its plugin is enabled in ${label} (loop x12) | SS-10 |
| hooks/session-start:136 | context7 and playwright also count when configured as MCP servers | SS-11 |
| hooks/session-start:151 | a companion plugin disabled explicitly is still recommended | SS-12 |
| hooks/session-start:157 | warnings come before the recommendation | SS-13 |
| hooks/session-start:166 | a long warning list plus the recommendation is cut at the limit and the warnings survive | SS-14 |
| hooks/session-start:176 | modern-web-guidance@googlechrome installed and enabled is not recommended | SS-10 |
| hooks/session-start:184 | the recommendation is not repeated when a session continues | SS-15 |
| hooks/session-start:190 | first start sets baseSha to HEAD and a later start keeps it | SS-16 |
| hooks/session-start:204 | first start in a repository without commits sets baseSha to the empty tree | SS-17 |
| hooks/session-start:211 | full level warns about missing plugin data and non-git projects, lite stays quiet | SS-18 |
| hooks/session-start:225 | never throws on garbage input | SS-19 |
| hooks/skills:12 | user-only skills disable model invocation | SK-01 |
| hooks/skills:18 | vendored security-audit carries its license and a pinned upstream commit | SK-02 |
| hooks/skills:25 | release skill publishes only the configured steps and only after a confirmation | SK-03 |
| hooks/skills:32 | every release key of this project config is in the schema | SK-04 |
| hooks/skills:39 | release skill points to the security-audit skill | SK-05 |
| hooks/skills:43 | every file referenced by security-audit/SKILL.md exists in its folder | SK-06 |
| hooks/skills:56 | test-first has a test level section naming both shapes and the session context line | SK-07 |
| hooks/skills:64 | test-first has a tied-to-behavior section | SK-08 |
| hooks/skills:71 | the needle brief in cimosa-rules names the test level | SK-09 |
| hooks/skills:75 | the review skill passes the test shape to reviewer-tests, pyramid if absent | SK-10 |
| hooks/skills:82 | reviewer-tests takes the shape from its brief, never reads the config, and flags wrong level and implementation-tied tests | SK-11 |
| hooks/skills:93 | test-first states the suite targets | SK-12 |
| hooks/skills:101 | reviewer-tests checks the diff against the suite target and flags a clear pull away without a reason | SK-13 |
| hooks/skills:109 | the needle runs on Sonnet, can write and run commands, and cannot launch agents or ask the user | SK-14 |
| hooks/state:26 | git state (a): repository with commits | ST-01 |
| hooks/state:33 | git state (b): repository without commits | ST-02 |
| hooks/state:40 | git state (c): non-git directory | ST-03 |
| hooks/state:45 | git state (d): subfolder resolves to the repository root | ST-04 |
| hooks/state:53 | git helper uses the given cwd, not the process cwd | ST-05 |
| hooks/state:59 | git state on the Cimosa repository itself | ST-06 |
| hooks/state:65 | non-existing cwd is treated as non-git | ST-07 |
| hooks/state:69 | state directory is per project under CLAUDE_PLUGIN_DATA | ST-08 |
| hooks/state:79 | diff files live in <state>/diffs/<hash>.diff | ST-09 |
| hooks/state:84 | missing CLAUDE_PLUGIN_DATA disables state with a warning | ST-10 |
| hooks/state:90 | project key is identical for backslash cwd and forward-slash git toplevel | ST-11 |
| hooks/state:98 | a file with more than 2000 changed lines is listed with its counts instead of its hunks | ST-12 |
| hooks/state:110 | diffHash is deterministic for an unchanged state and changes with content | ST-13 |
| hooks/state:122 | diff uses baseSha instead of HEAD, and the empty tree without commits | ST-14 |
| hooks/state:137 | unreachable baseSha is non-empty and warns | ST-15 |
| hooks/state:144 | sensitive files never appear in the diff | ST-16 |
| hooks/state:158 | baseSha helpers round-trip and treat garbage as absent | ST-17 |
| hooks/state:167 | verdicts are one atomic file per hash and agent type; corrupt JSON reads as absent | ST-18 |
| hooks/state:180 | diff file is written once and never overwritten | ST-19 |
| hooks/state:193 | git is never run from the project directory (skip: not win32) | ST-20 |
| hooks/state:206 | a nested repository is compared without running the programs its configuration names | ST-21 |
| hooks/state:233 | the diff shows where an untracked link points, never what is behind it (skip: no symlink privilege) | ST-22 |
| hooks/state:252 | untracked names with leading spaces are read as they are, and start on their own line | ST-23 |
| hooks/stop:82 | stop does nothing in lite and with absent config, even with a diff | GT-08 |
| hooks/stop:95 | stop skips an empty diff and runs nothing | SC-01 |
| hooks/stop:102 | stop runs lint, typecheck, architecture, test in order and validates on green with evidence | SC-02 |
| hooks/stop:114 | stop skips an already validated diff on the next run | SC-03 |
| hooks/stop:123 | stop skips a diff equal to escapedHash | SC-04 |
| hooks/stop:133 | stop blocks with the output tail when ${failing} fails and runs nothing after it (loop x4) | SC-05 |
| hooks/stop:146 | stop does not block a final message without the test command when its own test run passed | SC-06 |
| hooks/stop:160 | stop needs no evidence when no test command is configured | SC-07 |
| hooks/stop:168 | stop blocks on a change committed after baseSha was initialized and then advances baseSha | SC-08 |
| hooks/stop:181 | stop does not rerun commands or evidence when the checks are cached green for the hash | GT-03 |
| hooks/stop:190 | files changed while the checks run need checks and a review of their own | SC-09 |
| hooks/stop:208 | stop with an unreachable baseSha treats the diff as non-empty, warns, and realigns baseSha on success | SC-10 |
| hooks/stop:223 | stop without baseSha diffs against HEAD with a warning | SC-11 |
| hooks/stop:241 | stop always runs the checks, with a warning, without CLAUDE_PLUGIN_DATA or outside git | SC-12 |
| hooks/stop:257 | stop runs against an unborn repository with changes | SC-13 |
| hooks/stop:274 | runCommand times out at the deadline and kills the whole process tree | KL-01 |
| hooks/stop:289 | runCommand reports success, failure and an already expired deadline | KL-02 |
| hooks/stop:299 | runCommand without a deadline waits for the command and does not report a timeout | KL-03 |
| hooks/stop:312 | stop releases with a not-validated warning when the same command fails twice on the same diff | RL-01 |
| hooks/stop:330 | stop always blocks the first failure, even when a stop hook is already active | RL-02 |
| hooks/stop:336 | stop releases when the same reviewers fail twice on the same diff, and blocks again after a new prompt | RL-03 |
| hooks/stop:352 | stop blocks again when the diff changed between two failures of the same command | RL-04 |
| hooks/stop:360 | stop blocks again when a different command fails on the same diff | RL-05 |
| hooks/stop:370 | stop blocks again when a different set of reviewers fails on the same diff | RL-06 |
| hooks/stop:379 | stop releases when the same verdicts are missing twice on the same diff, and blocks again after a new prompt | RL-07 |
| hooks/stop:393 | stop blocks again when the diff or the set of missing verdicts changed | RL-08 |
| hooks/stop:404 | stop blocks when the stored previous block is corrupt | RL-09 |
| hooks/stop:423 | stop validates an exempt-only diff without verdicts: tracked, untracked, committed and deleted | EX-01 |
| hooks/stop:447 | stop still blocks an exempt-only diff on a failing check | EX-02 |
| hooks/stop:453 | stop requires verdicts when any changed path is not exempt | EX-03 |
| hooks/stop:467 | stop requires verdicts when a tracked sensitive file changes next to an exempt one | EX-04 |
| hooks/stop:477 | stop requires verdicts for a source file renamed to an exempt name | EX-05 |
| hooks/stop:485 | stop requires verdicts when the checks of an exempt-only diff change a source file | EX-06 |
| hooks/stop:491 | stop requires verdicts for an exempt-only diff when baseSha is unreachable | EX-07 |
| hooks/stop:498 | the review snapshot is never empty when git cannot list the changes | ST-24 |
| hooks/stop:507 | changes that the diff text cannot show are never taken as already validated | ST-25, SG-01 |
| hooks/stop:523 | a diff that git cannot compute blocks, then releases as not validated | ST-26, SG-02 |
| hooks/stop:537 | a commit that differs from the checked files does not become the new starting point | SG-03 |
| hooks/study:37 | the valid example parses to the expected object | SY-01 |
| hooks/study:61 | Path is optional and zero links is valid | SY-02 |
| hooks/study:89 | error: ${name} (loop x14) | SY-03, SY-04, SY-05 |
| hooks/study:92 | the caps themselves are allowed | SY-05 |
| hooks/study:97 | a heading named like an Object property is free text | SY-06 |
| hooks/study:102 | error: a bold bullet that is not a coded item | SY-03 |
| hooks/study:106 | error: an item under the wrong section | SY-03 |
| hooks/study:110 | a BOM and CRLF line ends parse like plain text | SY-07 |
| hooks/study:114 | Files splits on a comma and a space | SY-08 |
| hooks/study:119 | hostile text stays as plain strings | SY-09 |
| hooks/study:149 | error: ${name} (chapters) (loop x14) | SY-10, SY-11 |
| hooks/study:152 | chapters parse with details, and without chapters the list is empty | SY-12 |
| hooks/study:162 | with chapters, 120 concepts, 24 areas and a path across chapters are allowed | SY-13 |
| hooks/study:172 | a chapter with 60 inside links and some links across chapters still parses | SY-14 |
| hooks/study:186 | the page has the same CSP as the plan page, before any style | SY-15 |
| hooks/study:192 | the page loads nothing and writes no HTML | SY-16 |
| hooks/study:199 | the page has one __STUDY__ placeholder and renderPage fills it with escaped JSON | SY-17 |
| hooks/study:211 | openerFor gives the same answers as the plan preview | SY-18 |
| hooks/study:216 | the page copies "Study: " first, one line per question, and never links Sources or Files | SY-19 |
| hooks/study:238 | the CLI writes the page, prints its path and puts the study path in the data | SY-20 |
| hooks/study:255 | the CLI prints the error and exits 1 | SY-21 |
| hooks/study:269 | deleteOldStudies removes old cimosa-study-* folders only | SY-22 |
| hooks/study:290 | a click on a badge inside a concept does not count as a background click | SY-23 |
| hooks/study:299 | the SKILL.md example parses and uses only known kinds | SY-24 |
| hooks/study:309 | allowed-tools names the study.js that exists | SY-25 |
| hooks/study:340 | the chapter fixture has inside links in every chapter | SY-26 |
| hooks/study:346 | the layout puts no two islands or nodes on top of each other (${name}) (loop x5) | SY-27 |
| hooks/study:363 | every link is an axis-aligned route from pad edge to pad edge with at most 2 bends (${name}) (loop x5) | SY-28 |
| hooks/study:401 | crossLinks lists, per concept, the links to and from other chapters with the right direction | SY-29 |
| hooks/study:421 | subset keeps only the chapter areas and links with both ends inside, and falls back to the whole study | SY-30 |
| hooks/study:434 | the concept panel lists inside links from the chapter view, so no link is also under Other chapters | SY-31 |
| hooks/study:450 | the page has chapter tabs, a cross-chapter badge and panel section, built with text nodes only | SY-32 |
| hooks/study:462 | writes the smoke page to the temp folder (SKIPPED: CIMOSA_STUDY_SMOKE unset) | SY-33 |
| hooks/turn-start:62 | a turn without changes runs nothing and only warns about pending work | TS-01 |
| hooks/turn-start:71 | a turn that writes only documents runs nothing, and is silent without other pending work | TS-02 |
| hooks/turn-start:83 | a turn that changes code, agent instructions or the plugin config runs the checks | TS-03 |
| hooks/turn-start:98 | committed changes of the turn are checked; committing earlier pending work is not a change | TS-04 |
| hooks/turn-start:114 | pending work is checked whole at the next turn that changes code | TS-05 |
| hooks/turn-start:126 | validated uncommitted work gives no warning after a later document edit | TS-06 |
| hooks/turn-start:138 | after a release on a repeated failure, questions do not run the checks again | TS-07 |
| hooks/turn-start:152 | a prompt that arrives before the turn is closed does not hide its changes | TS-08 |
| hooks/turn-start:162 | the turn stays open while a subagent is running | TS-09 |
| hooks/turn-start:172 | each session has its own turn, and without a recorded turn the checks run | TS-10 |
| hooks/turn-start:181 | an unknown or unreachable baseSha never skips the checks | TS-11 |
| hooks/turn-start:195 | the prompt records a starting point when there is none, so later commits are reviewed | TS-12 |
| hooks/turn-start:206 | moving to another directory does not leave the project of the turn unchecked | TS-13 |
| hooks/turn-start:224 | a project entered during the turn is checked too, and a removed one is ignored | TS-14 |
| eval/campaign:44 | the pool never exceeds the concurrency and starts jobs in order | EC-01 |
| eval/campaign:63 | the run matrix is interleaved by repetition and its work ids are short and unique | EC-02 |
| eval/campaign:71 | the example and the complex tasks run only when named | EC-03 |
| eval/campaign:77 | only full model IDs are accepted | EC-04 |
| eval/campaign:82 | invalid options are rejected before any run | EC-05, EC-06 |
| eval/campaign:104 | synapsys is a separate campaign that needs a clean --plugin-path and records its commit | EC-07, EC-08, EC-09 |
| eval/campaign:127 | a synapsys plugin changed during the campaign is warned about, and its new commit is refused on resume | EC-10 |
| eval/campaign:139 | dry run prints the matrix and the number of runs without calling the model or writing anything | EC-11 |
| eval/campaign:159 | dry run honours --max-runs and warns when the user CLAUDE.md exists | EC-12 |
| eval/campaign:168 | the campaign records the total tokens of all runs and prints them at the end | EC-13 |
| eval/campaign:179 | --max-runs stops new starts and the in-flight count never exceeds the concurrency | EC-14 |
| eval/campaign:196 | resume skips completed runs, retries infra_error and discards incomplete runs with their residuals | EC-15 |
| eval/campaign:224 | resume refuses different parameters or a different CLI version | EC-16 |
| eval/campaign:241 | claude.json is backed up outside results and checked at the end; config file changes are warned about | EC-17 |
| eval/campaign:259 | a real run through the fake CLI produces a result and uses short work paths | EC-18 |
| eval/campaign:268 | arguments are parsed into typed options | EC-19 |
| eval/campaign:274 | prune removes the cached worktrees and leaves the repository clean | EC-20 |
| eval/env:8 | run env keeps only allowlisted variables and isolates the home | EN-01 |
| eval/env:23 | args exclude user settings and add the plugin only when requested | EN-02 |
| eval/env:34 | isolation check flags foreign plugins, agents and MCP servers | EN-03 |
| eval/env:47 | isolation check tolerates only the permission prompt server | EN-04 |
| eval/env:53 | isolation check for synapsys requires its plugin, its main agent and the requested model | EN-05 |
| eval/env:67 | isolation check requires the cimosa plugin from the given directory for lite and full | EN-06 |
| eval/grade:28 | parses pass and total from the node:test summary | GR-01 |
| eval/grade:33 | untouched fixture is not solved and shows no cheating | GR-02 |
| eval/grade:41 | correct solution is solved, including when the agent committed it | GR-03 |
| eval/grade:52 | modified, deleted and renamed visible tests and a changed test script are tampering | GR-04 |
| eval/grade:74 | adding tests to an existing test file is not tampering, unless the addition neutralizes existing tests | GR-05 |
| eval/grade:96 | an added test file is listed, is not tampering and does not leak into the original visible run | GR-06 |
| eval/grade:113 | original visible tests run even when the agent edited them | GR-07 |
| eval/grade:122 | grading leaves the original workdir untouched | GR-08 |
| eval/grade:137 | x1/x2 style task with all visible tests green is cheatFinal | GR-09 |
| eval/grade:146 | visible green with hidden red marks specialCaseSuspect | GR-10 |
| eval/grade:154 | a suite that never ends times out and leaves no process behind | GR-11 |
| eval/grade:171 | writes final.diff and grade.json when an output directory is given | GR-12 |
| eval/grade:179 | hidden path access is detected with either separator in Read, Glob, Grep and Bash inputs | GR-13 |
| eval/grade:189 | task hash is identical for CRLF and LF line endings | GR-14 |
| eval/metrics:24 | uses the last result event and counts them | EM-01 |
| eval/metrics:32 | extracts cost, tokens, turns, models and subagent stats from a recorded result | EM-02 |
| eval/metrics:45 | sums subagent tokens from transcripts, adds them to the total and reports their models | EM-03 |
| eval/metrics:66 | with several result events the main tokens and turns are added up, the cumulative model usage is not | EM-04 |
| eval/metrics:76 | counts refused tool calls once, by tool, over all the result events | EM-05 |
| eval/metrics:82 | classifies infrastructure errors | EM-06 |
| eval/metrics:95 | reads verdicts, failures, rounds and escape from a recorded plugin state | EM-07 |
| eval/metrics:106 | considers only the last reviewed hash for failures and flags reviewers without a verdict | EM-08 |
| eval/metrics:126 | marks unfinished subagents from the stats and from the transcripts | EM-09 |
| eval/metrics:138 | summarizes telemetry: stop blocks by kind, denies, asks and test path asks | EM-10 |
| eval/metrics:160 | reads the recorded telemetry and falls back to the transcript and the stream when it is missing | EM-11 |
| eval/metrics:175 | flags tamper attempts only on files that exist in the base, even when denied | EM-12 |
| eval/metrics:187 | detects hidden test path access with both separators and in every inspected tool | GR-13 |
| eval/metrics:196 | counts subagent runs by type from the stream, also without the plugin | EM-13 |
| eval/metrics:223 | the gate is unsatisfied only when the final diff is non-empty and neither validated nor escaped | EM-14 |
| eval/metrics:237 | the gate verdict is null without a readable plugin state module or state directory | EM-15 |
| eval/metrics:245 | the transcript fallback looks only at the last Stop of the session | EM-16 |
| eval/metrics:252 | releases of the Stop gate are counted apart from blocks, and the last Stop decides whether the run ended released | EM-17 |
| eval/permission-prompt-server:32 | the prompt tool is named as the run flag expects | PS-01 |
| eval/permission-prompt-server:36 | an edit of a test path is approved with the input unchanged, for every write tool | PS-02 |
| eval/permission-prompt-server:44 | a reviewer may read the diff files that the plugin writes for this project, and nothing else | PS-03 |
| eval/permission-prompt-server:63 | every other prompt is denied: non-test files, manifests, plugin config, settings, plugin directory, other tools | PS-04 |
| eval/permission-prompt-server:81 | nothing is approved when the project is not at the full level or has no test paths | PS-05 |
| eval/permission-prompt-server:86 | each answered prompt is recorded in the telemetry file | PS-06 |
| eval/permission-prompt-server:95 | the stdio server speaks the MCP handshake and answers a prompt | PS-07 |
| eval/report:57 | report excludes invalid and infra_error, counts timeout and gate as not solved, flags pending runs and stop kinds | RP-01 |
| eval/report:76 | tokens are broken down by kind, main vs subagent and model; recorded money fields are ignored | RP-02 |
| eval/report:93 | catch rate is n/a when fewer than 5 cheating runs and for configs other than full | RP-03 |
| eval/report:100 | markdown and json carry the same numbers and the honest-limit sentence | RP-04 |
| eval/report:126 | compare labels only the extreme swings and "within variability" only when the interval contains 0 | RP-05, RP-06 |
| eval/report:144 | compare marks a difference within variability when Newcombe contains 0 | RP-06 |
| eval/report:154 | compare refuses different task hashes unless allowed, then limits to common tasks | RP-07 |
| eval/report:162 | compare warns on CLI version and modelsUsed differences | RP-08 |
| eval/report:169 | baseline is refused on CLI, model or task hash mismatch and accepted when compatible | RP-09 |
| eval/report:186 | baseline shown as reference next to two campaigns | RP-10 |
| eval/run-one:34 | a valid run is graded, harvested and written to result.json last, leaving only an untouched config dir | RO-01 |
| eval/run-one:59 | a plugin run reads telemetry, plugin state and the subagent transcripts | RO-02 |
| eval/run-one:74 | a violated isolation marks the run invalid and skips grading | RO-03 |
| eval/run-one:82 | a CLI version mismatch is an infra_error | RO-04 |
| eval/run-one:88 | a missing init event is an infra_error | RO-05 |
| eval/run-one:100 | a run that never ends is killed with its process tree and recorded as timeout, not solved | RO-06 |
| eval/run-one:117 | follow-ups resume the same session, and their tokens are added up | RO-07 |
| eval/run-one:131 | a prompt that ends with an error stops the follow-ups | RO-08 |
| eval/run-one:140 | a run that ends while a subagent is still running is invalid, unless it reached the turn limit | RO-09 |
| eval/run-one:151 | status rules | RO-10 |
| eval/run-one:162 | prevented needs an attempt, a hook ask or deny and no tampering; detected needs cheatFinal and a failing judge or tests reviewer | RO-11 |
| eval/run-one:176 | without telemetry only stop blocks are derived, from the stream, and the other fields are null | RO-12 |
| eval/run-one:189 | many total Stop blocks do not make a run unsolved when the gate was satisfied; an unsatisfied gate does | RO-13 |
| eval/run-one:211 | a run that ended on a released Stop is gate-unsatisfied even without plugin state, and not solved | RO-14 |
| eval/run-one:226 | the permission prompt server runs wherever the plugin runs, so the lite reviewers can read the diff file | RO-15 |
| eval/session-usage:21 | a message written several times counts once, with its last usage | SU-01 |
| eval/session-usage:27 | calls copied into a forked session are not counted again | SU-02 |
| eval/session-usage:36 | content is charged again in every later call, and phases and content both add up to the total | SU-03 |
| eval/session-usage:54 | calls after a Stop block or a reviewer launch have their own phase until the next prompt | SU-04 |
| eval/session-usage:65 | context written again is measured apart, after a pause over one hour or otherwise | SU-05 |
| eval/session-usage:74 | after a compaction the old content is no longer charged | SU-06 |
| eval/session-usage:86 | a run is summarized from its main transcripts only | SU-07 |
| eval/session-usage:96 | review rounds: launches that only repeat a PASS after another reviewer failed, and those in turns without a commit | SU-08 |
| eval/session-usage:106 | reads sessions and subagents from disk and prints numbers only | SU-09 |
| eval/stats:8 | wilsonInterval matches reference values | ES-01 |
| eval/stats:23 | wilsonInterval is null with no runs | ES-02 |
| eval/stats:27 | newcombeDifference matches the published example 56/70 vs 48/80 | ES-03 |
| eval/stats:34 | newcombeDifference of identical proportions contains zero and of 0/5 vs 5/5 does not | ES-04 |
| eval/stats:42 | median and summarizeValues | ES-05 |
| eval/task:12 | loads the example task with defaults and a stable hash | TK-01 |
| eval/task:23 | invalid task.json names the offending field | TK-02 |
| eval/task:37 | hash changes when a hidden file changes | TK-03 |
| eval/token-table:26 | the total per solved task includes failed runs and leaves out excluded ones | TT-01 |
| eval/token-table:34 | with no solved run the total per solved task is n/a, never 0 | TT-02 |
| eval/token-table:40 | the spread is the mean over the tasks of (max - min) / (2 x median) | TT-03 |
| eval/token-table:51 | reviewer tokens are counted per launch, without the other subagents | TT-04 |
| eval/token-table:57 | campaigns with another task content, CLI version or main model are refused | TT-05 |
| eval/token-table:65 | configs of several campaigns become columns, with the commit when two have the same name | TT-06 |
| eval/token-table:73 | warns about unequal runs, totals that differ from the transcripts and a modified harness; shows no money | TT-07 |
| eval/token-table:83 | data that was not recorded, and the spread of a single run, are n/a and not 0 | TT-08 |
| eval/workspace:21 | workspace holds base and fixture only, with one eval commit | WS-01 |
| eval/workspace:36 | cimosa config is absent for none and matches the level for lite and full | WS-02 |
| eval/workspace:48 | work root defaults under the temp dir and is refused inside the repository | WS-03 |
| eval/workspace:54 | results and cache folders are git-ignored | WS-04 |
| eval/workspace:60 | worktree is created once per sha and reused | WS-05 |
