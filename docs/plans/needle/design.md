# Needle: design

## Goal

Fewer tokens, above all on the main model. The main session (Opus) plans, writes briefs, launches agents and checks their work; a Sonnet subagent, `cimosa:needle`, writes all the code. Evidence and current behavior are in `research.md`.

## Decisions taken with the user

| Topic | Decision |
|---|---|
| Who writes | Only `cimosa:needle` writes project files. The main session does not edit code |
| Who launches agents | The main session launches both the needle and the reviewers, all on Sonnet. The needle launches no agents |
| Enforcement | The file hook denies the main session's edits of project code. Shell commands are not blocked: the rule covers them |
| Activation | Always on, no option, at both levels (`lite` and `full`) |
| Commands and commit | The needle runs tests and checks and makes the commit when the brief asks for it; it reports results with the essential output only |
| Corrections | The main session continues the same needle with a message; if it cannot, it launches a new one with a full brief |
| Measure | One `full` run on `c2-bug-ledger` against the pilot's `full`, then merge to `main` |

## The needle

`agents/needle.md`:

- `model: sonnet`; tools Read, Edit, Write, MultiEdit, Bash, PowerShell, Grep, Glob; `disallowedTools: Agent, AskUserQuestion`.
- Does exactly the brief, with the minimal change. Decisions of design or scope, and anything that needs the user, go back to the main session as questions in the report, not as guesses.
- Runs the narrowest test first, then the project's test command. Commits only when the brief says so, with the user's git identity and no AI attribution.
- Reports in this order: files changed, commands run with their result (for tests the summary lines, for a failure the failing part only), open questions. No full output dumps.
- The hooks apply to it as to the main session: blocks, asks and the formatter after each edit.

## Bootstrap

The hook runs from the installed plugin, not from this working tree: this work is written as today, by the main session, and the rule applies to a session only after the new version is installed. In the eval run the plugin is a worktree of the measured commit, so the rule applies there.

## The brief

The main session writes every brief with: goal, files to change or read first, constraints from the spec or plan, tests that must pass, whether to commit, what not to touch. With `cimosa:test-first` the brief asks for the failing test first; the user's approval of that test is still asked by the main session, which then continues the same needle with the implementation.

## Enforcement in `pre-file.js`

A caller without `agent_type` is the main session. For Edit, Write, MultiEdit and NotebookEdit by the main session:

- **Allowed:** files outside the project root (for example memory and scratch files), and the files that `review-exemption.js` exempts from review: documents (`.md` and other document files, except instruction files such as `CLAUDE.md`, `SKILL.md` and files under `agents/`, `skills/`, `hooks/`, dot directories, and except test files) and the exempt config files, `.cimosa/config.json` among them, which keeps its ask. The check uses the path relative to the project root, after links are resolved, as the hook already does.
- **Denied** with this reason: "Cimosa: the main session does not edit code. Launch the cimosa:needle subagent with a brief." Everything else inside the project, on purpose: code, tests, manifests such as `package.json`, `.gitignore`, CI files and instruction files. A one-line change there also goes through the needle.

Subagents keep today's rules. The needle can write everything the hooks allow; the reviewers have no write tools.

Documents stay with the main session because a plan or design is written by the main model anyway: sending it through the needle would pay its output twice.

## Rules and skills

- `skills/cimosa-rules/SKILL.md` and `CORE_RULES` in `session-start.js`: "One writer: the cimosa:needle subagent writes the code; the main session plans, briefs, launches the needle and the reviewers, checks, and edits only documents. Other subagents only research and review." `CORE_RULES` stays within its length limit.
- `skills/test-first/SKILL.md` and `skills/plan-workflow/SKILL.md`: "implement" means "brief the needle".
- `skills/review/SKILL.md`: findings are fixed by continuing the needle.
- `docs/reference.md`: the needle in "Skills and agents"; accepted risks below.

## What does not change

The Stop hook runs at the end of the main turn and waits for running subagents, so the needle's work goes through the same checks and the same review gate, which diffs the work tree against `baseSha` whoever wrote it, so a commit made by the needle during the task stays in the reviewed diff. `SubagentStart` and `SubagentStop` still match only the reviewers.

## Accepted risks

- The main session can still write files from the shell. The rule forbids it; the hook does not.
- Sonnet makes more mistakes than Opus on hard changes. The main session must check the report and the diff, and each correction costs a round.
- A brief that is too thin makes the needle read the code again: part of the saving is lost.
- Total tokens fall less than the main model's tokens, because the needle reads the files again (about 16% in the pilot, against about 90% on the main model).
- No option to turn it off, chosen by the user: a project where the needle works badly has no way back except an older version.

## Measure

One run: `full`, `c2-bug-ledger`, Opus 5.5, at the commit of this work, against `c2-bug-ledger__full__r1` of the pilot (1.53M total, 1.39M on Opus, solved). Expected: solved, Opus tokens under 50% of the pilot's, total under 1.2 times the pilot's. It is one run against one run, with no spread: the thresholds say whether the result is worth a merge, they do not prove a saving.

The transcript must show: the needle wrote the code and the tests without stalling on permission prompts, the main session continued the same needle at least once or launched a new one when it could not, no loop of denied edits, no file written by the main session from the shell, the reviewers ran on the final diff, and the commit has no AI attribution.

If the run is not solved, or the main model's tokens are not lower, nothing is merged: the result goes to the user with the transcript findings.

## Out of scope

An option to turn the needle off, blocking shell writes, a Sonnet main session, changes to the reviewers.
