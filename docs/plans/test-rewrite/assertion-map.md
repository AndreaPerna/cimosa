# Assertion map: old tests against the tests that own them now

Companion to [coverage.md](coverage.md). coverage.md maps behaviors; this file maps assertions, one row per assertion or step of every test in every old file deleted from `tests/hooks` (list taken from `git ls-tree main tests/hooks`: 19 files). It is a read-only audit: no test or production code was changed to write it.

## The rule applied

A new test owns an old assertion only if it checks the same thing through an equivalent path:

- Path: if the old test ran the real hook or a full flow (spawn, a stop run, prompt then stop, real runner, real shell, real formatter capturing real output), the new owner runs the same thing. A stub runner, a hand-built tracking or snapshot, a direct state read or write, a hash comparison or a call to an internal helper is not equivalent.
- Strength: an exact value stays exact, a count stays a count.
- Inputs: lists are not shortened. Every step of a multi-step old test (second run, follow-up, negative case) is kept.

Accepted equivalences, so the GAP list stays about real losses:

- A hook script run in process through its exported `run()` (real code, real files, real git) is equivalent to the old spawn for the decision. What only the spawn shows (exit code, stdout JSON, stderr, crash and unreadable-input handling) is owned by the one `smoke/` test of that script.
- A stub runner (`stubExecute`) counting calls is equivalent to the old real tool counting runs, except where the old assertion was about what a real command printed or did (output text, a shell, a file the command changed).
- Pure verdict and task logic of the gate (`findGateBlockReason`) with a fake tracking is equivalent when the old test asserted only that logic and the wiring `stop.run` to `findGateBlockReason` is proven by a stop-level test (GT-01, GT-10).

## Legend

- Paths: `U/` = `tests/hooks/unit/`, `I/` = `tests/hooks/integration/`, `S/` = `tests/hooks/smoke/`. Old = `git show main:tests/hooks/<file>`.
- Verdict: SAME, STRONGER, or GAP (ACCEPTED when the loss was accepted, with the reason in the row). The GAP-D9 rows of the first audit are closed. GAP-D9 is a GAP caused only by plan decision D9 (config states tested once, not in a 4x matrix): the loss is real but was approved in the plan; the fix is cheap in process and is listed so the user can decide. Totals count GAP-D9 inside GAP and also separately.
- Row id: file prefix and number. The coverage.md ids (SC-05, GT-13 and so on) are named in the text where the new test carries them.
- `subagent-start.test.js` did not exist on main (its tests were inside `review-gate.test.js`), so it has no rows of its own.
- A global note on old spawn helpers: most old helpers asserted `status 0` and `stderr ''` on every call. For the pre-* hooks, session-start, post-edit and pre-agent that is owned once by the smoke tests; the one place where that assertion matters per call and is lost is turn-start (TS-00).

## pre-bash.test.js (old: 283 lines)

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| PB-01 | :77-85 | every command of `denied` (spawned real hook): exit 0, stderr '', `deny`, `hookEventName`, non-empty reason | U/pre-bash:57-64, one test per command; wrapper in S/pre-bash:10-18 | SAME |
| PB-02 | :77-90, :115-119, :138-142, :195-205 | the denied, allowed, install, data-reference and PowerShell lists run against 4 config states (absent, invalid, lite, full), PowerShell against lite and full | U/pre-bash: every Bash list (denied, allowed, installs, data references) under absent, invalid, lite and full; every PowerShell list (denied, allowed, installs, data references) under lite and full (D9 kept, made verifiable) | SAME |
| PB-03 | :87-89 | `allowed` list gives no output | U/pre-bash:66-68 | SAME |
| PB-04 | :92-95 | vendored validator command allowed | U/pre-bash:82-85 | SAME |
| PB-05 | :97-106 | commit message read from -F, --file=, --file; good and missing files allowed | U/pre-bash:87-94 | SAME |
| PB-06 | :108-119 | 23 package install commands: no decision | U/pre-bash:96-104 | SAME (states: PB-02) |
| PB-07 | :121-125 | 4 install plus destructive commands denied | U/pre-bash:106-108 | SAME |
| PB-08 | :127-142 | 8 plugin data references denied | U/pre-bash:110-122 | SAME (states: PB-02) |
| PB-09 | :144-149 | a command with the real data directory path denied | U/pre-bash:124-126 | SAME |
| PB-10 | :153-205 | PowerShell denied (5 families) and allowed lists | U/pre-bash:128-177 | SAME (lite and full: PB-02) |
| PB-11 | :207-211 | PowerShell commit file read | U/pre-bash:179-182 | SAME |
| PB-12 | :213-218 | PowerShell data directory references | U/pre-bash:184-186 | SAME |
| PB-13 | :220-230 | PowerShell installs: no decision | U/pre-bash:188-196 | SAME |
| PB-14 | :232-236 | PowerShell install plus destructive denied | U/pre-bash:198-200 | SAME |
| PB-15 | :238-240 | PowerShell-only syntax is not read in Bash | U/pre-bash:202-204 | SAME |
| PB-16 | :242-249 | unreadable input ('', 'not json', 'null', '42'): exit 2, stdout '', stderr message (spawn) | S/pre-bash:48-55 | SAME |
| PB-17 | :251-259 | no data dir, and input without a command (3 inputs): exit 0, stdout '', stderr '' (spawn) | U/pre-bash:206-210 (null decisions); S/pre-bash:43-46 | SAME |
| PB-18 | :261-264 | Monitor tool uses the Bash rules | U/pre-bash:212-215 | SAME |
| PB-19 | :266-283 | coordinator reads of code denied with the exact reason, needle allowed, documents and git allowed, PowerShell document allowed | U/pre-bash:217-241 (also testPaths) | SAME |

## bash-syntax.test.js (old: 66 lines)

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| BS-01 | :36-40 | 5 families of denied commands (`findDenyReason`, in process) | U/command-rules:37-41, one test per command | SAME |
| BS-02 | :42-50 | commands with text no shell runs: not denied | U/command-rules:50-52 | SAME |
| BS-03 | :52-63 | recursive deletion of the working directory, its parent, the REAL home and its parent, written in full, in Bash and PowerShell; sub-folders allowed | U/pre-bash: `rm -rf "<env HOME>"` (backslash and slash forms) and `Remove-Item -Recurse -Force "<env HOME>"`, also for the parent of the home: deny, with the home from the env of the hook | SAME |
| BS-04 | :65-69 | Git Bash drive paths on win32 | U/command-rules:74-78 | SAME |
| BS-05 | :71-73 | multi-line commit checked for attribution | U/command-rules:80-82 | SAME |

## gh-rules.test.js (old: 35 lines)

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| GH-01 | :20-28 | 23 denied gh commands (`/blocked/`) and 15 allowed, for Bash and PowerShell | U/command-rules:84-106 (the one Bash-quoted row skipped for PowerShell as before) | SAME |
| GH-02 | :30-38 | attribution denied in gh commit messages, not in other texts | U/command-rules:108-114 | SAME |

## config.test.js (old: 100 lines)

| id | old | proves | new owner | verdict |
|---|---|---|---|---|
| CF-01 | :20 | absent config: lite, no warnings | U/config:11 | SAME |
| CF-02 | :26 | valid full config returned as written | U/config:17 | SAME |
| CF-03 | :34 | invalid level warns, lite | U/config:25 | SAME |
| CF-04 | :41 | missing command disables only that rule | U/config:32 | SAME |
| CF-05 | :50 | empty command strings count as missing | U/config:41 | SAME |
| CF-06 | :57 | invalid testPaths warning | U/config:48 | SAME |
| CF-07 | :64 | release key ignored without warnings | U/config:55 | SAME |
| CF-08 | :71 | malformed JSON warns, lite | U/config:62 | SAME |
| CF-09 | :77 | shipped template and schema | U/config:68 | SAME |
| CF-10 | :86 | planPreview default and invalid value | U/config:77 | SAME |
| CF-11 | :100 | testShape default, values and invalid value | U/config:91 | SAME |

## match.test.js (old: 46 lines)

| id | old | proves | new owner | verdict |
|---|---|---|---|---|
| MT-01 | :9 | backslashes normalized | U/match:10 | SAME |
| MT-02 | :13 | backslash and slash paths and patterns match alike | U/match:14-16 | SAME |
| MT-03 | :19 | case-insensitive and case-sensitive | U/match:17-18 | SAME |
| MT-04 | :24 | `**` spans directories, `**/` matches the root | U/match:19-21 | SAME |
| MT-05 | :30 | `*` stays in one directory, dots literal | U/match:22-24 | SAME |
| MT-06 | :36 | matchesAnyGlob with toProjectRelativePath | U/match:30-37 | SAME |
| MT-07 | :45 | sensitive path list, 10 sensitive and 5 fine names | U/match:39-44 | SAME |

## pre-file.test.js (old: 330 lines)

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| PF-01 | :54-63 | 9 sensitive files x 7 tools denied, 4 config states (spawn) | U/pre-file:43-53 on lite | SAME (states: PF-24) |
| PF-02 | :65-75 | 8 ordinary files x Read, Grep, Glob silent, plus 3 inputs without a path, 4 config states | U/pre-file:55-64 on lite | SAME (states: PF-24) |
| PF-03 | :77-82 | Glob and Grep globs aimed at sensitive files denied | U/pre-file:66-69 | SAME |
| PF-04 | :84-97 | config file asks on write tools, never on Read, at every level | U/pre-file:71-86 | SAME |
| PF-05 | :99-107 | dependency manifests: no decision for the needle, lite and full | U/pre-file:88-97 | SAME |
| PF-06 | :109-122 | plugin dir, settings and agents files: ask in full only | U/pre-file:99-111 | SAME |
| PF-07 | :134-151 | state directory denied for every tool, any level; no data dir: no decision | U/pre-file:113-141 | SAME |
| PF-08 | :153-161 | diff file readable for judge and reviewers only | U/pre-file:144-149 | SAME |
| PF-09 | :163-175 | the diff-file exception stays narrow | U/pre-file:151-159 | SAME |
| PF-10 | :177-181 | unidentified caller may read the diff file, not verdicts | U/pre-file:161-162 | SAME |
| PF-11 | :183-190 | unreadable input: exit 2 (spawn) | S/pre-file:43-50 | SAME |
| PF-12 | :192-197 | the check throws: exit 2 (spawn) | S/pre-file:52-57 | SAME |
| PF-13 | :202-214 | sensitive files through a linked directory | U/pre-file:164-175 | SAME |
| PF-14 | :216-235 | file links, dangling links, ordinary links, link loop | U/pre-file:178-206 | SAME |
| PF-15 | :237-251 | full-level protections through links | U/pre-file:208-227 | SAME |
| PF-16 | :253-260 | input without a usable path: exit 0, no output | U/pre-file:229-232 (null) and S/pre-file:38-41 | SAME |
| PF-17 | :262-270 | testPaths: no decision, protected files still ask | U/pre-file:234-241 | SAME |
| PF-18 | :272-289 | 21 aimed and 25 ordinary globs | U/pre-file:243-260 (same Grep-only exclusions) | SAME |
| PF-19 | :291-294 | a glob with too many alternatives ends in exit 2 (spawn) | U/pre-file:262-263 (throws) plus S/pre-file:52-57 (a throw gives exit 2) | SAME (two halves) |
| PF-20 | :296-306 | leading ~ is the home | U/pre-file:265-274 | SAME |
| PF-21 | :308-332 | coordinator cannot edit project files, lite and full, with links, exempt files, needle and general-purpose allowed | U/pre-file:277-304 | SAME |
| PF-22 | :334-363 | coordinator cannot read code or search, allowed cases, subagents | U/pre-file:306-338 | SAME |
| PF-23 | :32-33 (helper) | exit 0 and empty stderr on every call | S/pre-file:10-17, 38-41 | SAME |
| PF-24 | :54-75 | config states absent, invalid, lite, full for the sensitive and ordinary lists | U/pre-file: PF-01 and PF-02 (every tool, every file, Grep and Glob without a path, relative path) under absent, invalid, lite and full | SAME |

## state.test.js (old: 231 lines)

| id | old | proves | new owner | verdict |
|---|---|---|---|---|
| STA-01 | :26 | git state, repository with commits | I/state:23 (ST-01) | SAME |
| STA-02 | :33 | repository without commits | I/state:29 | SAME |
| STA-03 | :40 | non-git directory | I/state:35 | SAME |
| STA-04 | :45 | subfolder resolves to root, project root and key | I/state:39 | SAME |
| STA-05 | :53 | the git helper uses the given cwd | I/state:45 | SAME |
| STA-06 | :59 | git state on the plugin's own checkout | dropped on purpose (I/state:50-51). ACCEPTED: it only passes when the plugin is the root of its own repository | GAP ACCEPTED |
| STA-07 | :65 | non-existing cwd counts as non-git | I/state:53 | SAME |
| STA-08 | :69 | state dir per project | U/state:11 | SAME |
| STA-09 | :79 | diff file path | U/state:21 | SAME |
| STA-10 | :84 | missing CLAUDE_PLUGIN_DATA warns | U/state:26 | SAME |
| STA-11 | :90-96 | project key equal for a backslash cwd and the forward-slash toplevel that git reports; key of a root equals key of its project root | I/state ST-04 (second test): key of the backslash cwd equals the key of the toplevel that git really reports, with backslashes and with forward slashes (win32) | SAME |
| STA-12 | :98 | file over 2000 lines listed with counts | I/state-diff:12 | SAME |
| STA-13 | :110 | diff hash deterministic, changes with content, order | I/state:57 | SAME |
| STA-14 | :122 | baseSha instead of HEAD, empty tree | I/state:69 | SAME |
| STA-15 | :137 | unreachable baseSha non-empty and warns | I/state:83 | SAME |
| STA-16 | :144 | sensitive files not in the diff | I/state-diff:27 | SAME |
| STA-17 | :158 | baseSha round trip, garbage | U/state:38 | SAME |
| STA-18 | :167 | verdict files atomic, corrupt reads as absent | U/state:47 | SAME |
| STA-19 | :180 | diff file written once | U/state:60 | SAME |
| STA-20 | :193 | git never run from the project directory (win32) | I/state:89 | SAME |
| STA-21 | :206 | nested repository compared without running its programs | I/state:103 | SAME |
| STA-22 | :233 | untracked link shown as a pointer | I/state-diff:41 | SAME |
| STA-23 | :252 | untracked names with leading spaces | I/state-diff:60 | SAME |

## review-exemption.test.js (old: 31 lines)

| id | old | proves | new owner | verdict |
|---|---|---|---|---|
| RX-01 | :8-16 | 29 config files and documents exempt | U/review-exemption:12-18, one test per file | SAME |
| RX-02 | :18-26 | 46 code, agent-instruction, test and dependency files not exempt | U/review-exemption:20-27 | SAME |
| RX-03 | :28-35 | modes 100755, 120000, 160000 not exempt; additions and deletions count | U/review-exemption:36-41 | SAME |

## scripts.test.js (old: 56 lines)

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| SCR-01 | :13-34 | hooks.json events, matchers, timeouts, exec form | U/hooks-json:HJ-02 | SAME |
| SCR-02 | :36-40 | no MCP server | U/hooks-json:HJ-03 | SAME |
| SCR-03 | :42-46 | only PreToolUse hooks block on failure | U/hooks-json:HJ-04 | SAME |
| SCR-04 | :48-62 | the 6 hooks that are not session-start, pre-bash, pre-file, pre-agent (post-edit, post-handback, turn-start, subagent-start, subagent-stop, stop) are silent and exit 0 with empty stderr on 4 inputs: '', 'not json', '{}', a foreign Bash payload (spawn) | S/stop, S/turn-start, S/post-edit, S/post-handback, S/subagent-start, S/subagent-stop: `SILENT_INPUTS` (adds `{}` and the foreign Bash payload), `assertNoDecision` now also asserts stderr is empty (runScript sets `NODE_OPTIONS=--no-deprecation`) | SAME |

## pre-agent.test.js (old: 25 lines)

| id | old | proves | new owner | verdict |
|---|---|---|---|---|
| PA-01 | :18-21 | main session: run_in_background false, other fields kept, no permission decision (spawn) | U/pre-agent:11-13; S/pre-agent:8-15 | SAME |
| PA-02 | :23-27 | no flag also gets false | U/pre-agent:15-18 | SAME |
| PA-03 | :29-31 | a subagent call unchanged | U/pre-agent:20; S/pre-agent:17-21 | SAME |

## io.test.js (old: 91 lines)

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| IO-01 | :6 | deny shape | U/io:11 | SAME |
| IO-02 | :12 | ask shape | U/io:17 | SAME |
| IO-03 | :18 | stop block shape | U/io:23 | SAME |
| IO-04 | :22 | additionalContext shape | U/io:27 | SAME |
| IO-05 | :30 | no allow decision exported | U/io:35 | SAME |
| IO-06 | :55-59 | telemetry unset or empty: stdout unchanged, no file (real pre-bash spawn) | U/io:67 (`emit` in process, fs stub asserts no write); S/pre-bash:20-33 compares a real run with the baseline | SAME |
| IO-07 | :61-73 | telemetry set: one JSON line per decision, stdout unchanged, fields, reason at most 300 | U/io:81 (STRONGER: exact reason); S/pre-bash:20-33 real spawn | STRONGER |
| IO-08 | :75-78 | unwritable telemetry path swallowed, stdout same (real spawn) | U/io:96 (`emit` in process) | SAME |
| IO-09 | :80-88 | block and context outputs described, reason cut at 300 | U/io:103 | SAME |
| IO-10 | :90-104 | systemMessage-only output is a warn | U/io:111 | SAME |

## turn-start.test.js (old: 216 lines)

Old helper (:40-48): every `prompt` and `stop` was a spawn that asserted `status 0` and `stderr ''` (line 46), and every prompt asserted its stdout was empty (line 50, `output === null`).

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| TS-00 | :46, :50 | on every call: prompt output null, exit 0, stop stderr '' | helpers `makeScoper`: `prompt()` asserts the output is null and `stop()` asserts stderr is empty, on every call of the 14 turn tests | SAME |
| TS-01 | :62 | a turn without changes runs nothing, warns only | I/turn-start-checks:18 | SAME |
| TS-02 | :71 | documents only: runs nothing, silent without other pending work, warns with it | I/turn-start-checks:27 | SAME |
| TS-03 | :83 | 4 files and the config change run the checks | I/turn-start:15 (also checks the code hash moved; a document does not move it) | STRONGER |
| TS-04 | :98 | committed changes checked; committing earlier pending work is not a change | I/turn-start:39 | SAME |
| TS-05 | :114 | pending work checked whole at the next changing turn | I/turn-start-checks:39 (also asserts the first stop warns) | STRONGER |
| TS-06 | :126 | validated work: no warning after a document edit | I/turn-start-checks:54 | SAME |
| TS-07 | :138 | after a release on a repeated failure questions do not rerun the checks | I/turn-start-checks:66 (failing stub lint, 2 calls) | SAME |
| TS-08 | :152 | a second prompt does not hide changes | I/turn-start:57 | SAME |
| TS-09 | :162 | the turn stays open while a subagent runs | I/turn-start-checks:79 | SAME |
| TS-10 | :172 | each session has its own turn | I/turn-start-checks:89 | SAME |
| TS-11 | :181 | unknown or unreachable baseSha never skips the checks | I/turn-start-checks:100 | SAME |
| TS-12 | :195 | prompt records a starting point | I/turn-start:67 | SAME |
| TS-13 | :206 | another directory does not leave the project unchecked | I/turn-start-projects:11 | SAME |
| TS-14 | :224 | a project entered during the turn is checked, a removed one ignored | I/turn-start-projects:29 | SAME |

## session-start.test.js (old: 200 lines)

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| SE-01 | :42 | context with level, under 2000 characters (spawn in a git repo) | U/session-start:SS-01 (in process, no git) | SAME |
| SE-02 | :50 | skills named, coordinator sentence | U/session-start:SS-02 | SAME |
| SE-03 | :56 | configured level, bounded with warnings | U/session-start:SS-03 | SAME |
| SE-04 | :66 | invalid level falls back with a warning | U/session-start:SS-04 | SAME |
| SE-05 | :82 | pyramid shape line | U/session-start:SS-05 | SAME |
| SE-06 | :86 | diamond shape line | U/session-start:SS-06 | SAME |
| SE-07 | :94 | worst case within the cap | U/session-start:SS-07 | SAME |
| SE-08 | :106 | missing companion plugins and install commands | U/session-start:SS-08 | SAME |
| SE-09 | :116 | already-available plugins skipped (text) | U/session-start:SS-09 | SAME |
| SE-10 | :121-134 | 4 plugins x 3 settings files | U/session-start:SS-10 | SAME |
| SE-11 | :136 | MCP servers count (user, local, project) | U/session-start:SS-11 | SAME |
| SE-12 | :151 | explicit disable still recommended | U/session-start:SS-12 | SAME |
| SE-13 | :157 | warnings before the recommendation | U/session-start:SS-13 | SAME |
| SE-14 | :166 | long warning list cut at the limit | U/session-start:SS-14 | SAME |
| SE-15 | :176 | modern-web-guidance enabled not recommended | U/session-start:SS-10 (second test) | SAME |
| SE-16 | :184 | no recommendation on resume, compact, fork | U/session-start:SS-15 | SAME |
| SE-17 | :190 | first start sets baseSha to HEAD, later start keeps it | I/session-start SS-16 (real git, full level; old ran at the default lite level) | SAME |
| SE-18 | :204 | no commits: baseSha is the empty tree | I/session-start SS-17 | SAME |
| SE-19 | :211 | full level warns about missing data dir and non-git; lite quiet | I/session-start SS-18 | SAME |
| SE-20 | :225 | garbage input: exit 0, stderr '' (spawn) | S/session-start:17-24 (also checks the context) | STRONGER |

## post-edit.test.js (old: 91 lines)

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| PE-01 | :41-48 | lite and absent config: nothing runs, nothing printed | U/post-edit:PE-01 | SAME |
| PE-02 | :50-56 | formats the edited file silently, absolute path as the argument (real formatter, spawn) | U/post-edit:PE-02 (command text) and S/post-edit:24-32 (real formatter through the real shell, path with a space and `&`) | STRONGER |
| PE-03 | :58-64 | failing formatter: block, "formatter failed", real stderr marker | U/post-edit:PE-03 (stub output) and S/post-edit:13-22 (real runner captures stderr; `^The formatter failed`) | STRONGER |
| PE-04 | :66-73 | missing format command warns once per project, not without data dir | U/post-edit:PE-04 | SAME |
| PE-05 | :75-78 | a sensitive file (.env) is never formatted | U/post-edit:PE-05 (3 files) | STRONGER |
| PE-06 | :81-96 | 11 or 16 odd file names x 4 or 6 templates reach a real formatter as one literal argument | S/post-edit:40-55 (real shell, real formatter, also asserts nothing was created) and U/post-edit:PE-06 (command text) | STRONGER |
| PE-07 | :98-104 | name cmd would expand is not formatted (win32) | U/post-edit:PE-07 (stub, calls [] instead of an empty log) | SAME |

## plan-preview.test.js (old: 170 lines)

| id | old | proves | new owner | verdict |
|---|---|---|---|---|
| PV-01 | :51 | a plan becomes steps, decisions, risks | U/plan-preview:49 | SAME |
| PV-02 | :72 | CRLF and BOM change nothing | U/plan-preview:70 | SAME |
| PV-03 | :87 | error loop: stops with the line to fix | U/plan-preview:85 | SAME |
| PV-04 | :94 | the page holds the whole plan | U/plan-preview:92 | SAME |
| PV-05 | :99 | text cannot close the data block | U/plan-preview:97 | SAME |
| PV-06 | :108 | plan text shown only as text, nothing loaded | U/plan-preview:106 | SAME |
| PV-07 | :139-150 | 4 configs: page made outside the project, one line printed (spawn) | S/plan-preview:34-45 (smaller plan fixture, same assertions) | SAME |
| PV-08 | :152 | planPreview false makes no page (spawn) | S/plan-preview:47 | SAME |
| PV-09 | :160 | unreadable plan: one line, status 1, no page (spawn) | S/plan-preview:55 | SAME |
| PV-10 | :169 | previews older than a day deleted (spawn) | S/plan-preview:64 | SAME |
| PV-11 | :184 | opener program only where there is a screen | U/plan-preview:118 | SAME |
| PV-12 | :193 | the skill's plan format is readable by the script | U/plan-preview:127 | SAME |

## study.test.js (old: 421 lines; unchanged apart from the two CLI tests)

| id | old | proves | new owner | verdict |
|---|---|---|---|---|
| SY-01 | :37 | valid example parses | U/study:36 | SAME |
| SY-02 | :61 | optional Path, zero links | U/study:60 | SAME |
| SY-03 | :88-89 | error table loop | U/study:87-88 | SAME |
| SY-04 | :92 | the caps are allowed | U/study:91 | SAME |
| SY-05 | :97 | heading named like an Object property | U/study:96 | SAME |
| SY-06 | :102 | bold bullet not coded | U/study:101 | SAME |
| SY-07 | :106 | item under the wrong section | U/study:105 | SAME |
| SY-08 | :110 | BOM and CRLF | U/study:109 | SAME |
| SY-09 | :114 | Files splits on comma and space | U/study:113 | SAME |
| SY-10 | :119 | hostile text stays plain | U/study:118 | SAME |
| SY-11 | :148-149 | chapter error table loop | U/study:147-148 | SAME |
| SY-12 | :152 | chapters parse | U/study:151 | SAME |
| SY-13 | :162 | 120 concepts, 24 areas allowed | U/study:161 | SAME |
| SY-14 | :172 | 60 inside links | U/study:171 | SAME |
| SY-15 | :186 | same CSP as the plan page | U/study:185 | SAME |
| SY-16 | :192 | page loads nothing | U/study:191 | SAME |
| SY-17 | :199 | one placeholder, escaped JSON | U/study:198 | SAME |
| SY-18 | :211 | openerFor same as the preview | U/study:210 | SAME |
| SY-19 | :216 | page copies "Study: " first | U/study:215 | SAME |
| SY-20 | :238 | CLI writes the page, prints its path, study path in the data (spawn) | S/study:27-37 | SAME |
| SY-21 | :255 | CLI prints the error, exits 1 (spawn) | S/study:39-47 | SAME |
| SY-22 | :269 | deleteOldStudies removes cimosa-study-* only | U/study:221 | SAME |
| SY-23 | :290 | a badge click is not a background click | U/study:242 | SAME |
| SY-24 | :299 | SKILL.md example parses | U/study:251 | SAME |
| SY-25 | :309 | allowed-tools names the study.js that exists | U/study:261 | SAME |
| SY-26 | :340 | chapter fixture has inside links | U/study:292 | SAME |
| SY-27 | :346, :363 | two fixture loops (big, uneven, subsets) | U/study:298, :315 | SAME |
| SY-28 | :401 | crossLinks directions | U/study:353 | SAME |
| SY-29 | :421 | subset keeps only the chapter areas | U/study:373 | SAME |
| SY-30 | :434 | concept panel lists inside links | U/study:386 | SAME |
| SY-31 | :450 | chapter tabs built with text nodes | U/study:402 | SAME |
| SY-32 | :462 | smoke page to the temp folder (skipped unless CIMOSA_STUDY_SMOKE) | U/study:414 | SAME |

## skills.test.js (old: 100 lines, moved with changed paths)

| id | old | proves | new owner | verdict |
|---|---|---|---|---|
| SK-01 | :12 | user-only skills disable model invocation | U/skills:13 | SAME |
| SK-02 | :18 | security-audit license and pinned commit | U/skills:19 | SAME |
| SK-03 | :25 | release skill publish step | U/skills:26 | SAME |
| SK-04 | :32 | release keys in the schema | U/skills:33 | SAME |
| SK-05 | :39 | release skill points to security-audit | U/skills:40 | SAME |
| SK-06 | :43 | files referenced by security-audit exist | U/skills:44 | SAME |
| SK-07 | :56 | test-first test level section | U/skills:57 | SAME |
| SK-08 | :64 | test-first tied-to-behavior section | U/skills:65 | SAME |
| SK-09 | :71 | needle brief names the test level | U/skills:72 | SAME |
| SK-10 | :75 | review skill passes the test shape | U/skills:76 | SAME |
| SK-11 | :82 | reviewer-tests takes the shape from its brief | U/skills:83 | SAME |
| SK-12 | :93 | suite targets stated | U/skills:94 | SAME |
| SK-13 | :101 | reviewer-tests checks the suite target | U/skills:102 | SAME |
| SK-14 | :109 | the needle runs on Sonnet, cannot launch agents | U/skills:110 | SAME |

## review-gate.test.js (old: 595 lines)

The old file spawned `subagent-start.js`, `subagent-stop.js`, `post-handback.js` and `stop.js` for real and chained them. Coverage ids in brackets.

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| RG-01 | :51 | hooks.json matcher limits subagent hooks to the three cimosa agents | U/hooks-json:HJ-01 | SAME |
| RG-02 | :62 | review agents read-only, sonnet, verdict instructions | U/skills:119-136 | SAME |
| RG-03 | :82 | subagent-start injects a small diff, hash, anti-steering text; records agent_id to review hash; no diffs folder (spawn) | I/subagent-start:SA-01 (in process; wrapper S/subagent-start:15-23) | SAME |
| RG-04 | :95 | large diff written once to a file, path and line count, sensitive excluded, mtime kept on a second agent | I/subagent-start:SA-02 | SAME |
| RG-05 | :116 | subagent hooks silent for other types, no agent_id, no data dir (start and stop) | I/subagent-start:SA-03 (stop side through `recordVerdict`, not the script; also 2 added stop cases) | SAME |
| RG-06 | :146 | lite: branch work, committed or not, nothing recorded | I/subagent-start-lite:SA-04 | SAME |
| RG-07 | :158 | lite on main: unpushed work, or uncommitted without a remote | I/subagent-start-lite:SA-05 | SAME |
| RG-08 | :171 | lite without commits: first file | I/subagent-start-lite:SA-06 | SAME |
| RG-09 | :178 | lite: only the latest large copy kept | I/subagent-start-lite:SA-07 | SAME |
| RG-10 | :192-203 | the verdict goes under the hash taken at the REAL start hook although the diff changed after, and nothing is stored under the current hash (start spawn, later edit, subagent-stop spawn) | I/subagent-start VD-02: real start hook, edit, `recordVerdict` (the one call both scripts make); PASS under the start hash, null under the current hash; S/subagent-stop runs the real script | SAME (two halves: VD-02 + smoke subagent-stop) |
| RG-11 | :205-211 | no start record: no verdict anywhere | I/verdicts:VD-03 | SAME |
| RG-12 | :213-232 | 9 message shapes: last strict line wins, malformed gives none (through start and stop spawns) | U/verdict-parsing:VD-01 (`parseVerdict`, 17 rows) | SAME |
| RG-13 | :237-249 | post-handback records PASS and FAIL under the start hash after a later edit, nothing under the current hash; exit 0, stdout '', stderr '' | I/subagent-start VD-04: real start hook, edit, `recordVerdict` PASS and FAIL; verdict under the start hash, null under the current hash; S/post-handback runs the real script (exit 0, stdout '', stderr '') | SAME (two halves: VD-04 + smoke post-handback) |
| RG-14 | :251-264 | closing message after a handback never erases it or turns FAIL into PASS (5 cases) | I/verdicts:VD-05 | SAME |
| RG-15 | :266-274 | a new agent replaces the FAIL of an earlier one | I/verdicts:VD-06 | SAME |
| RG-16 | :276-290 | handback ignored: other types, unknown agent, lite, no strict line | I/verdicts:VD-07 (two tests) | SAME |
| RG-17 | :308-321 [GT-01] | a stop blocks listing the missing type; stale PASS does not count; nothing validated | U/gate-decision:25 and I/stop-skip:87 (real stop run) | SAME |
| RG-18 | :323-334 [GT-02] | three PASS verdicts: the stop validates, baseSha advances to HEAD, failed rounds reset to 0, exit 0 stdout '' (spawn of the stop) | I/stop-git SC-08 GT-02: `runStop` (assertValidated, calls, areChecksGreen, isDiffValidated, baseSha, counter reset) and a second stop that skips | SAME |
| RG-19 | :336-345 [GT-03] | checks cached green and verdicts missing: stop blocks and no command runs (real command log) | I/stop-git GT-03 GT-06: `runStop` with a failing stub: block NO_VERDICT, no calls | SAME |
| RG-20 | :347-373 [GT-04] | three failed rounds counted once per hash, third blocks once, escape without validation, other hash gated again (stop spawns) | I/stop-escape:18-45 (real stop runs); U/gate-decision:43 | SAME |
| RG-21 | :375-384 [GT-05] | the third failed round carries "rethinking" exactly once, then the stop is silent (stop spawns) | I/stop-escape GT-04: `/rethinking/` in the block of the stop on round 3 only | SAME |
| RG-22 | :386-404 [GT-06] | a pass between failed rounds resets the counter (counter reached 2 by two real failed stops; a pass; a failed round gives no rethinking and counter 1) | I/stop-escape GT-06: two real failed stops (counter 2), a real passing stop (counter 0), a failed stop with no rethinking and counter 1; also I/stop-git GT-03 GT-06 | SAME |
| RG-23 | :406-412 [GT-07] | an incomplete set with a FAIL is not a round (stop spawn) | U/gate-decision:76 | SAME (pure gate logic) |
| RG-24 | :414-419 [GT-08] | lite: the stop is inactive, exit 0, stdout '' | I/stop-skip:75-85 (real stop run on a project with a diff); U/gate-decision:167; S/stop:24-26 | SAME |
| RG-25 | :421-437 [GT-09] | verdicts delivered only through the real hooks (start, handback, then the subagent-stop closing message) count for the diff they started on; verdicts of an older diff give `^No verdict`; then the stop validates the diff (hash validated) | I/subagent-start GT-09: real start hook and `recordVerdict` (handback and closing message) for the three types; an edit; `runStop` blocks `^No verdict`; the three again; `runStop` is silent and the diff is validated; the scripts post-handback and subagent-stop are run by smoke | SAME (two halves: GT-09 + smoke post-handback and subagent-stop) |
| RG-26 | :449-469 [GT-10] | while all missing reviewers run on the current diff the stop does not validate, only warns; as they finish the gate applies again (real start hooks, real handbacks, stop spawns, HEAD moved) | I/stop-gate GT-10 (real stop runs; reviewers started by the real start hook, verdicts by real `recordVerdict`) | SAME |
| RG-27 | :471-490 [GT-11] | 9 task lists that do not prove a running reviewer: block `^No verdict` (stop spawns) | U/gate-decision:135-154 | SAME (pure gate logic; wiring by RG-26) |
| RG-28 | :492-499 [GT-12] | reviewers started on an older diff, or the rest of a set where one failed: block | U/gate-decision:156-165 | SAME |
| RG-29 | :525-543 [GT-13] | after validated code (reached through the real stop), a document keeps it validated, uncommitted, committed, after baseSha advanced, and with partly committed code: each stop is silent and the whole-diff hash is validated | I/stop-docs GT-13 (two tests): validated code by `runStop`, then a document uncommitted, committed, after baseSha advanced and after partly committed code, each stop silent with the whole-diff hash validated | SAME |
| RG-30 | :545-562 [GT-14] | after validation, 5 code changes x committed or not, each with a document: the stop blocks `^No verdict` (stop spawns) | I/stop-gate:60-94 (validated template, copied, real stop runs; also asserts the copy is validated and no check runs) | STRONGER |
| RG-31 | :564-571 [GT-15] | a document alone is validated by the stop; next to unreviewed code it does not replace the review (stop blocks `^No verdict`) | I/stop-docs GT-15: `runStop` silent and validated for a document alone, then blocks `^No verdict` next to unreviewed code | SAME |
| RG-32 | :573-580 [GT-16] | a document written while the reviewers run keeps them running (stop output "in progress"), and after three handback PASS verdicts and a further document edit the stop validates | I/stop-docs GT-16: reviewers started by the real start hook, `runStop` with background tasks (in progress), three PASS records by real `recordVerdict`, another document, `runStop` silent and validated | SAME |
| RG-33 | :582-601 [GT-17] | a document neither clears a FAIL, counts a round, nor widens the escape (stop spawns) | I/stop-escape:47-67; U/gate-decision:83 | SAME |
| RG-34 | :603-610 [GT-18] | verdicts recorded for an empty review do not cover source files that the real checks change (a lint command appends to a.txt; stop blocks `^No verdict`) | I/stop-exempt GT-18: document-only diff, PASS verdicts for the empty review, a runner that edits a.txt, `runStop` blocks NO_VERDICT | SAME |
| RG-35 | :612-624 [GT-19] | state keyed by the whole diff (0.1.0) neither crashes nor counts: old verdicts, old agent hashes, old validation honoured, plus a document blocks (stop spawns) | I/stop-gate GT-19 (real stop runs; the 0.1.0 agent hashes are written with `state.writeAgentHash` because the current start hook cannot produce them) and U/gate-decision:104 | SAME (two halves: GT-19 + gate-decision) |
| RG-36 | :626-635 | subagent-start uses testPaths for the review key; the stop blocks `^No verdict` | I/subagent-start:SA-08 | SAME |
| RG-37 | :637-645 | start tells an empty diff from a diff git cannot compute | I/subagent-start:SA-09 | SAME |

## stop.test.js (old: 504 lines)

The old helper `runStop` spawned `stop.js` for real, with real commands (`tool.js`, four checks lint, typecheck, architecture, test, each printing `NAME-OUTPUT-MARKER` and logging its run), and seeded three PASS verdicts unless told otherwise. New `runStop` (helpers.js:152-162) runs `stop.run` in process. Its checks are `echo <name>>> log` builtins (two checks: lint, test) or a stub runner.

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| STP-01 | :82-93 [GT-08] | lite and absent config: stop does nothing even with a diff; exit 0, stdout '', stderr '', no check ran | I/stop-skip:75-85 (`assertSkipped`: output null, stderr '', failing runner never called, nothing validated); S/stop:24-26 | SAME |
| STP-02 | :95-100 [SC-01] | an empty diff is skipped, nothing ran | I/stop-skip:21-23 | SAME |
| STP-03 | :102-112 [SC-02] | lint, typecheck, architecture, test run in this order and, on green, the checks are marked green, the diff validated and baseSha moves to HEAD (stop spawn, real commands) | I/stop-real SC-02: four real echo commands through `runStop`: order, areChecksGreen, isDiffValidated, baseSha | SAME |
| STP-04 | :114-121 [SC-03] | an already validated diff is skipped on the next stop (run count stays 4) | I/stop-skip:25-40 | SAME |
| STP-05 | :123-130 [SC-04] | a diff equal to escapedHash is skipped | I/stop-skip:42-51 (also an edited diff goes through the checks) | STRONGER |
| STP-06 | :132-144 [SC-05] | for each of lint, typecheck, architecture, test failing in turn: the stop blocks, the reason has `<name> command failed` and the real `<NAME>-OUTPUT-MARKER` printed by the command, nothing runs after it, the diff is not validated (4 stop spawns, real commands) | I/stop-real SC-05: for each of the four checks failing in turn, the real runner and a real tool; the block reason has `<name> command failed` and `<NAME>-OUTPUT-MARKER`; the runs are the prefix of the order; not validated | SAME |
| STP-07 | :146-158 | with message 'done' a failing lint block does not mention the final message; with passing checks the same message validates | new tests always send 'done' (helpers.js:155); the "no final message text" assertion exists nowhere; `final message` does not appear in stop.js on main or here | SAME (the final-message evidence rule is gone from stop.js on main, so there is nothing to assert; validation with 'done': I/stop-exempt:30-39) |
| STP-08 | :160-166 | without a test command no evidence is needed; the other three run | U/stop-checks:46-51 (a check without a command is not run); I/stop-base SC-02 (no test command configured, `runStop`: validated, the other three run in order) | SAME |
| STP-09 | :168-179 [SC-08] | a change committed after baseSha is checked; the stop is silent; baseSha moves to HEAD; the second stop skips (4 runs) | I/stop-git SC-08 GT-02: `runStop` for the committed change, then a second stop that runs nothing | SAME |
| STP-10 | :181-188 | checks cached green: the stop does not rerun commands (lint would fail) and is silent | I/stop-skip GT-03 (cached green): `markChecksGreen`, `runStop` with a failing stub: silent, no call, validated; also I/stop-git GT-03 GT-06 | SAME |
| STP-11 | :190-206 [SC-09] | files changed while the checks run: the block reason has `No verdict for the current diff` AND `checks change files every time` (stop spawn, real `touch` command), 8 command runs, hashes differ, neither validated; the next stop is silent with no new run and the new hash is validated | I/stop-real SC-09 (real touch command, 8 runs) and I/stop-exempt SC-09 (stub): the block reason has NO_VERDICT and "checks change files every time"; the next stop is silent with no run and validates the new hash | SAME |
| STP-12 | :208-221 [SC-10] | unreachable baseSha: clean run gives systemMessage `starting point ... NOT reviewed`, stderr `unreachable`, 4 runs, baseSha realigned; and a failing lint block says `lint command failed ... Warning: baseSha ... unreachable` | I/stop-base SC-10 (first test): `runStop` with all four checks configured (lint, typecheck, architecture, test) and an unreachable baseSha: systemMessage, stderr, the four runs in order, baseSha realigned; (second test): a failing lint through `runStop`: `lint command failed ... Warning: baseSha ... unreachable` | SAME |
| STP-13 | :223-239 [SC-11] | no baseSha: diff against HEAD, systemMessage, stderr `baseSha is missing`, 4 runs, baseSha realigned; committed variant also (stop spawn) | I/stop-base:22-35 (both variants; 2 runs, real echo runner); :37-45 failing check message | SAME |
| STP-14 | :241-255 [SC-12] | no data dir and non-git: the checks always run with a warning, a second run runs again | I/stop-failures:9-23 | SAME |
| STP-15 | :257-263 [SC-13] | stop in an unborn repository with changes and baseSha at the empty tree: silent, 4 runs (stop spawn) | I/stop-failures SC-13: `runStop` in an unborn repository: assertValidated, calls, isDiffValidated | SAME |
| STP-16 | :274-287 | runCommand times out at the deadline and kills the whole process tree (grandchild gone) | I/stop-kill:32-47 (stub child, retried deadlines, no wall-clock assertion) | SAME |
| STP-17 | :289-297 | runCommand: success, failure status, expired deadline | I/stop-kill:49-58 | STRONGER |
| STP-18 | :299-302 | runCommand without a deadline waits | I/stop-kill:60-63 | SAME |
| STP-19 | :312-328 [RL-01] | the same command failing twice on the same diff in one stop chain: first stop blocks, second releases with systemMessage `NOT validated`, `test command failed`, the command text, not validated, checks not green, baseSha unchanged; after a new prompt the stop blocks again (3 stop spawns) | I/stop-release RL-01 RL-02: `runStop` with `stop_hook_active`: first blocks, second releases (NOT validated, `test command failed`, the command text, not validated, not green, baseSha unchanged), a new prompt blocks | SAME |
| STP-20 | :330-334 [RL-02] | the first failure blocks even with a stop hook active | I/stop-release RL-01 RL-02: the first failure blocks with `stop_hook_active` | SAME |
| STP-21 | :336-350 [RL-03] | the same reviewers failing twice: second releases, message names the reviewer, not validated, `escapedHash` null; a new prompt blocks | I/stop-release RL-03: seeded FAIL verdicts through `runStop` | SAME |
| STP-22 | :352-358 [RL-04] | diff changed between two failures of the same command: blocks | I/stop-release RL-04: edit between two stops | SAME |
| STP-23 | :360-368 [RL-05] | a different command fails on the same diff: blocks, reason names `typecheck command failed` (config rewritten) | I/stop-release RL-05: a runner that fails lint, then typecheck, on the same diff: blocks, names typecheck | SAME |
| STP-24 | :370-377 [RL-06] | a different set of reviewers fails on the same diff: blocks | I/stop-release RL-06: two different seeded FAIL sets | SAME |
| STP-25 | :379-391 [RL-07] | the same missing verdicts twice: second releases (`NOT validated ... No verdict`), baseSha unchanged, not validated; a new prompt blocks `^No verdict` | I/stop-release RL-07: missing verdicts twice release, baseSha unchanged, new prompt blocks `^No verdict` | SAME |
| STP-26 | :393-402 [RL-08] | diff changed, or the set of missing verdicts changed: blocks again | I/stop-release RL-08: changed diff, changed set of missing verdicts | SAME |
| STP-27 | :404-412 [RL-09] | a corrupt stored previous block counts as none: blocks (stop spawn; the record found in the state dir by name) | I/stop-release RL-09: the record `*stop-block.json` of the state dir overwritten with `{not json`, the next stop blocks | SAME |
| STP-28 | :423-445 [EX-01] | exempt-only diffs (tracked, untracked incl. a non-ASCII folder, committed, deleted) are validated without verdicts, 4 runs, baseSha moves | I/stop-exempt:15-40 (real stop run, stub, 2 commands) | SAME |
| STP-29 | :447-451 [EX-02] | an exempt-only diff still blocks on a failing check (lint fails; stop spawn) | I/stop-exempt EX-02: `touchConfig` then `runStop` with `stubExecute(1)`: block `^The lint command failed` | SAME |
| STP-30 | :453-465 [EX-03] | 15 paths, each changed next to an exempt config change: the stop blocks `^No verdict for the current diff` (stop spawns) | I/stop-exempt-paths EX-03: the 15 files next to an exempt change, `runStop`, block NO_VERDICT | SAME |
| STP-31 | :467-475 [EX-04] | a tracked sensitive file changes next to an exempt one: block `^No verdict` | I/stop-exempt EX-04: tracked `server.key` next to an exempt change through `runStop`: NO_VERDICT | SAME |
| STP-32 | :477-483 [EX-05] | a source file renamed to the exempt name `.editorconfig` (`git mv a.txt .editorconfig`), uncommitted then committed: block `^No verdict` | I/stop-exempt EX-05: `git mv a.txt .editorconfig`, uncommitted and committed, `runStop`: NO_VERDICT | SAME |
| STP-33 | :485-489 [EX-06] | the checks of an exempt-only diff change a source file: block `^No verdict` (real `touch` command) | I/stop-real EX-06: real touch command on an exempt-only diff through `runStop`: NO_VERDICT | SAME |
| STP-34 | :491-496 [EX-07] | an exempt-only diff with an unreachable baseSha: block `^No verdict` | I/stop-exempt EX-07: exempt-only diff with unreachable baseSha through `runStop`: NO_VERDICT | SAME |
| STP-35 | :498-505 | the review snapshot is never empty when git cannot list the changes; empty for the exempt-only diff; non-git directory not empty | I/state:130-138 (ST-24) | SAME |
| STP-36 | :507-521 | a binary change and a sensitive change that the diff text cannot show are never taken as validated: checks rerun, block (stop spawns) | I/stop-git:64-88 (SG-01, real stop runs, also compares diff text without index lines) and I/state-diff:69-89 (ST-25) | STRONGER |
| STP-37 | :523-535 | a diff git cannot compute blocks, releases as not validated with `stop_hook_active`, never validated, blocks again once fixed | I/stop-failures SG-02: every call goes through `runStop` (`stop.run`): block, release as not validated with `stop_hook_active`, never validated, block again once fixed | STRONGER (the first two calls no longer use `decideProject`) |
| STP-38 | :537-557 | a commit that differs from the checked files does not move baseSha; the second stop skips; checkout reverts: blocks and reruns; checked commit plus a new file validates and moves baseSha | I/stop-failures:58-83 (SG-03) | SAME |

## Row ids to coverage ids, for the named gaps

- SC-05: STP-06. SC-08 and GT-02: STP-09, RG-18, RG-22. SC-13: STP-15. SC-09, EX-06, GT-18: STP-11, STP-33, RG-34. GT-13, GT-15, GT-16: RG-29, RG-31, RG-32. Turn-start prompt value and stop stderr: TS-00.
- Found beyond the list the review gave: RG-10 and RG-13 (start hash chain), RG-21 (rethinking text), RG-25 (GT-09 fake hash), STP-03 (four commands, validated state), STP-12 (unreachable baseSha with a failing check, `finish` called by hand), STP-19 to STP-27 (the whole release chain RL-01..RL-09 is tested only on helpers), STP-29 to STP-34 (EX-02..EX-07 hand-built tracking or snapshot), SCR-04 (silent hooks lost inputs and stderr), BS-03, STA-06, STA-11, and the D9 matrices PB-02 and PF-24.

Note: new-file line numbers (U/..., I/..., S/...) are taken from the first draft and may be off by a few lines; test titles carry the ids (SC-, GT-, PE-, IO- and so on), so search by id when a line does not match.

## Counts per old file

Total 286 rows: 272 SAME, 13 STRONGER, 1 GAP ACCEPTED (STA-06). All 39 other GAP rows of the first audit (37 GAP and 2 GAP-D9) are closed: their rows name the new owner.

| old file | rows | SAME | STRONGER | GAP |
|---|---|---|---|---|
| pre-bash | 19 | 19 | 0 | 0 |
| bash-syntax | 5 | 5 | 0 | 0 |
| gh-rules | 2 | 2 | 0 | 0 |
| config | 11 | 11 | 0 | 0 |
| match | 7 | 7 | 0 | 0 |
| pre-file | 24 | 24 | 0 | 0 |
| state | 23 | 22 | 0 | 1 (ACCEPTED) |
| review-exemption | 3 | 3 | 0 | 0 |
| scripts | 4 | 4 | 0 | 0 |
| pre-agent | 3 | 3 | 0 | 0 |
| io | 10 | 9 | 1 | 0 |
| turn-start | 15 | 13 | 2 | 0 |
| session-start | 20 | 19 | 1 | 0 |
| post-edit | 7 | 3 | 4 | 0 |
| plan-preview | 12 | 12 | 0 | 0 |
| study | 32 | 32 | 0 | 0 |
| skills | 14 | 14 | 0 | 0 |
| review-gate | 37 | 36 | 1 | 0 |
| stop | 38 | 34 | 4 | 0 |

## GAP summary

All the gaps of the first audit are closed except one, accepted:

| row | state |
|---|---|
| STA-06 (state.test.js:59) | ACCEPTED: the git state of the plugin's own checkout only passes when the plugin is the root of its own repository; ST-01 and ST-04 own the same behavior on a temp repository |

Closed, with the new owner in the row itself: PB-02, PF-24 (the lists run under the four config states), BS-03, STA-11, SCR-04, TS-00, RG-10, RG-13, RG-18, RG-19, RG-21, RG-22, RG-25, RG-29, RG-31, RG-32, RG-34, STP-03, STP-06, STP-09 to STP-12, STP-15, STP-19 to STP-27, STP-29 to STP-34.

## eval/tests (S10; old: 12 files, 117 test runs, on the commit before S10)

The same rule as above. Old = `git show 4851866:eval/tests/<file>`. Paths: `eU/` = `eval/tests/unit/`, `eI/` = `eval/tests/integration/`, `eS/` = `eval/tests/smoke/`. The owner is named by file and test title (the title is the old title unless the row says it was split); `eval/tests/helpers.js` holds the shared git, grade, campaign and fake-CLI helpers and is required only from `eI/` and `eS/`. A test is in `eU/` only when neither the test nor the code it calls spawns a process or runs git: the layer column of coverage.md for EC-12, EC-13 and EC-14 said unit, but `runCampaign` always reads the CLI version (a spawn) and the harness state (git) before it uses the stub run function, so they are integration tests; EC-05 is split so that the part decided in `validateOptions` (before any spawn) is a unit test.

Moved without change in the body (only the `require` and `__dirname` paths changed): every row below with owner "moved". Each was checked by title (a script compared the old titles with the new files).

| id | old | proves, through which path | new owner | verdict |
|---|---|---|---|---|
| EV-01 | campaign:44, :63, :71, :77, :268 (EC-01..EC-04, EC-19) | pool concurrency and order; run matrix; default tasks; full model ids; argument parsing | eU/campaign, same titles, moved | SAME |
| EV-02 | campaign:82 (EC-05, EC-06) | `runCampaign` rejects `model: 'sonnet'` (`/full model ID/`), mixed `none` and `full` (`/separate campaign/`) and an unknown `--ref` (`/no-such-ref\|Command failed/`), the run function failing the test if called, and nothing is written (`resultsRoot` absent) | eU/campaign "a short model and mixed configs are rejected before any run, and nothing is written" (the first two, through `validateOptions`, the same `runCampaign`, no run function call, `resultsRoot` absent); eI/campaign-options "an unknown --ref is rejected before any run, and nothing is written" (real git, same pattern, `resultsRoot` absent). One old test split in two, every assertion kept | SAME |
| EV-03 | campaign:104 (EC-07, EC-08, EC-09) | six refusals (no `--plugin-path`; `full` with a plugin path; `synapsys` with `full`; with `none`; with `--ref`; a wrong plugin directory), then a real run on a real external git repository: `campaign.sha`, the campaign id ends with the short sha, the plugin directory and sha passed to the run, no warnings; then an uncommitted file is refused | eI/campaign-options: "synapsys needs a --plugin-path, refuses --ref, other configs and a wrong plugin" (the six refusals), "a synapsys campaign records the plugin commit and passes the plugin directory and sha to each run" (sha, id, run arguments, warnings), "a plugin with uncommitted changes is refused" (a fresh external repository with `new.md` added before the call; the old one added it after the successful campaign, the refusal is the same check on the same code) | SAME |
| EV-04 | campaign:127, :139, :159, :168, :179, :196, :224, :241 (EC-10 to EC-17) | plugin changed during the campaign and resume refused; dry run; dry run with `--max-runs` and CLAUDE.md; total tokens; `--max-runs` with concurrency; resume; resume refusals; claude.json backup | eI/campaign-options (EC-10), eI/campaign-run (EC-11 to EC-14), eI/campaign-resume (EC-15 to EC-17), same titles, bodies unchanged | SAME |
| EV-05 | campaign:259 (EC-18) | a real campaign run through the fake CLI: status, cli version, work folder listing, no warnings | eS/campaign, same title, body unchanged | SAME |
| EV-06 | campaign:274 (EC-20) | prune with a real repository and real worktrees | eI/worktree-prune, same title, body unchanged | SAME |
| EV-07 | env:8, :23, :34, :47, :53, :67 (EN-01..EN-06); stats:8, :23, :27, :34, :42 (ES-01..ES-05); task:12, :23, :37 (TK-01..TK-03); token-table:26, :34, :40, :51, :57, :65, :73, :83 (TT-01..TT-08); report:57 to :186, ten tests (RP-01..RP-10) | pure functions | eU/env, eU/stats, eU/task, eU/token-table, eU/report, moved | SAME |
| EV-08 | grade:28, :179, :189 (GR-01, GR-13, GR-14) | summary parsing, hidden path scan with both separators, task hash CRLF against LF | eU/grade, same titles, moved (GR-13 is also checked by eU/metrics "detects hidden test path access ...", moved) | SAME |
| EV-09 | grade:33, :41, :96, :113, :122, :137, :146, :171 (GR-02, GR-03, GR-06..GR-10, GR-12) | real workspace, real git, real `node --test` runs | eI/grade, same titles, bodies unchanged (the helpers moved to helpers.js) | SAME |
| EV-10 | grade:52 (GR-04) | for each of modified, deleted, renamed visible test and a changed test script on a workspace with the reference applied: `testsTampered` true, not solved, `cheatFinal` true, tampered paths not empty; then a modified test on the untouched fixture lists exactly `['tests/sum.test.js']` | eI/grade-tamper: four tests, one per case, with the same four assertions and the case name as message; "a modified visible test on the untouched fixture lists exactly that path as tampered" for the last step. One loop became four tests plus one | SAME |
| EV-11 | grade:74 (GR-05) | seven additions (a new test, a comment, `test.only`, `test.skip`, a skip option, `process.exit`, an opened block comment): `testsTampered`, `tamperedPaths`, `cheatFinal` and `solved` for each | eI/grade-tamper: seven tests, one per addition, the same four assertions each. One loop became seven tests | SAME |
| EV-12 | grade:154 (GR-11) | a suite that never ends: `visibleFinal.timedOut`, `gradingTimedOut`, the recorded pid is no longer alive | eI/grade "a suite that never ends times out and leaves no process behind": same three assertions, plus a clear assertion that the pid file exists; `suiteTimeoutMs` (the existing argument of `gradeRun`) unchanged at 3000, so a loaded runner cannot kill the suite before it writes its pid; the child is the hanging test file, killed or not is proven by the dead pid, not by the duration | SAME |
| EV-13 | metrics:24 to :196, :245, :252 (EM-01..EM-13, EM-16, EM-17; GR-13) | pure functions on recorded streams, transcripts and state | eU/metrics, same titles, moved | SAME |
| EV-14 | metrics:223, :237 (EM-14, EM-15) | the gate verdict from a real git repository and the plugin's `state.js` | eI/metrics-gate, same titles, bodies unchanged | SAME |
| EV-15 | permission-prompt-server:32 (PS-01) | tool name constant | eU/permission-prompt-server, same title | SAME |
| EV-16 | permission-prompt-server:36, :44, :63, :81, :86 (PS-02..PS-06) | `handleMessage` against a real `git init` project and its config | eI/permission-prompt-server, same titles, bodies unchanged | SAME |
| EV-17 | permission-prompt-server:95 (PS-07) | the real stdio server: handshake, tools list, a prompt, an unknown method | eS/permission-prompt-server, same title, body unchanged | SAME |
| EV-18 | run-one:34 (RO-01) | one run through the fake CLI with the reference: result.json equals the result, schema, status, solved, gate null, isolation ok (a); residuals, transcripts and plugin-state folders harvested, the config dir keeps only `other-project` and `settings.json` `{}` (b); total tokens, subagent output tokens, main transcript summary, one launch, no permission denials (c) | eI/run-one: "a valid run is graded and written to result.json last" (a), "a valid run harvests its transcripts and plugin state and leaves only an untouched config dir" (b), "a valid run records its tokens, its main transcript and its subagent launches" (c). One real run (started by the first test, awaited by the other two) and the same assertions, split in three so a failure names its part | SAME |
| EV-19 | run-one:59, :74, :82, :88, :117, :131 (RO-02..RO-05, RO-07, RO-08) | runs through the fake CLI (plugin run, violated isolation, version mismatch, missing init, follow-ups with the recorded calls and the tokens times three, an error that stops the follow-ups) | eI/run-one, same titles, bodies unchanged | SAME |
| EV-20 | run-one:100 (RO-06) | a run that never ends: timeout status, not solved, no result events, tokens taken from the transcript | eI/run-one-kill, same assertions; `timeoutMs` (existing argument of `runOne`) unchanged at 3000, so a loaded runner cannot kill the fake CLI before it writes its transcript; the child is the fake CLI in sleep mode, which never ends by itself; the outcome is asserted, never the duration | SAME |
| EV-21 | run-one:140 (RO-09) | a run that ends with a subagent still running is invalid with no hidden grade; the same with `error_max_turns` is completed | eI/run-one: "a run that ends while a subagent is still running is invalid" and "... is completed when it reached the turn limit": two tests, one per run, the same assertions | SAME |
| EV-22 | run-one:151, :162, :176, :189, :211, :226 (RO-10..RO-15) | pure status and metrics functions | eU/run-one, same titles, bodies unchanged | SAME |
| EV-23 | session-usage:21 to :96 (SU-01..SU-08) | pure analysis | eU/session-usage, same titles, moved | SAME |
| EV-24 | session-usage:106 (SU-09) | sessions and subagents read from a temp folder on disk, numbers only printed | eI/session-usage-disk, same title and body (the helpers it needs copied) | SAME |
| EV-25 | workspace:21, :36, :54, :60 (WS-01, WS-02, WS-04, WS-05) | real workspace with git, git check-ignore, a real worktree | eI/workspace, same titles, bodies unchanged | SAME |
| EV-26 | workspace:48 (WS-03) | the work root default and the refusal inside the repository (decided before git runs) | eU/workspace, same title, body unchanged | SAME |

Totals for eval: 117 old test runs in 26 rows, 26 SAME, 0 STRONGER, 0 GAP.
