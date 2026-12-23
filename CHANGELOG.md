# Changelog

## 0.8.0 (2026-12-23)

### Added

- **Compaction keeps the thread of the work.** When Claude Code compacts a session, by itself or with `/compact`, Cimosa tells the summary what to keep: the last needle report, the reviewer findings still open, what you approved or decided, the plan and the step in progress. It adds to what you write after `/compact`, and works in `lite` and `full`.
- **Clean start after a plan approval.** When you approve a plan you can continue in the same session or start clean: Claude marks the plan as approved, stops and gives you the two commands to type, `/clear` and `/cimosa:plan-workflow <topic>`.

### Changed

- **Resuming a plan follows `Status: approved`.** With that line at the top of `plan.md`, a new session goes on without asking for your approval again. Without it, the plan is reviewed and approved again, also when you approved it only in the chat.
- A step of a plan counts as done when it is ticked and committed: one that is only ticked is reviewed and committed first.
- A plan that changes in substance after the approval needs a new one.

## 0.7.0 (2026-12-23)

### Added

- **Design map.** For a change that touches 3 or more connected components, `/cimosa:plan-workflow` writes a `## Map` section in `design.md`, and the plan preview draws it in a Design tab: components and links, today and after, with a panel and corrections for each component. The design reviewer compares the map with the text, the steps and the code.

### Changed

- **New look of the plan preview.** A red thread sews the steps that are done, up to the needle at the next one to do, in place of the isometric blocks.

### Removed

- **`/cimosa:study`.** The skill is gone. The `docs/study/` files it wrote stay in your project.

## 0.6.0 (2026-12-12)

### Added

- **`/cimosa:study`.** Studies a codebase area or a topic, writes the findings to `docs/study/<slug>/study.md` and opens a visual map of them in your browser. Questions copied from the page can be pasted in the chat to go deeper. Links are drawn as elbow lines, and a large study is split into chapters, one tab and one map each, with a `↗` badge and an "Other chapters" list in the panel for links across chapters.
- The needle agent can use `Monitor`, so it can wait for a long test run in the background until the summary appears.
- `modern-web-guidance` is now one of the recommended plugins.
- **`testShape` config key.** `"pyramid"` (default) or `"diamond"` chooses the test level that `test-first` and `reviewer-tests` expect, and the session start message states it. Existing projects with a diamond-style suite now get pyramid flags unless they set `"testShape": "diamond"`. Suite targets are guidance: pyramid about 80% unit tests, diamond about 70% integration tests. Older plugin versions reject `testShape` in schema validation, so a project config with the key fails there.
- **Tests tied to behavior.** `test-first` and `reviewer-tests` require each test to be tied to a stated behavior.

### Changed

- **`Explore` runs on Sonnet.** Wherever the coordinator is told to use the built-in `Explore` agent for questions, it launches it with `model: "sonnet"`, never Opus.
- At session start, warnings now come before the plugin recommendations in the context.

## 0.5.2 (2026-12-11)

### Fixed

- **An approved plan runs to the end.** After the user approves a `plan-workflow` plan, the coordinator runs every step without stopping or asking again, and the plan's approval covers the `test-first` approvals for its tests. It stops only for a blocker, an unfixable failing check, a decision that belongs to the user, or a review verdict that needs a design change.

## 0.5.1 (2026-12-11)

### Changed

- **The needle uses simple commands.** One shell command per call, files written with Write and Edit, no `cd`, chains or heredocs: fewer permission prompts and refused calls.
- **Large files are summarized for the reviewers.** A file with more than 2,000 changed lines appears in the reviewers' diff with its name and line counts instead of its content; they can read it in the working tree. This avoids hundreds of thousands of tokens on large generated files.
- **The reviewers check the change against the spec.** `reviewer-correctness` reads the project's spec and plan documents and fails a change that breaks a stated rule; `reviewer-tests` asks for a direct test of each such rule.

## 0.5.0 (2026-12-10)

### Changed

- **The main session is a coordinator.** It no longer reads project code: Read, Grep and the shell readers (`cat`, `Get-Content`, ...) of code are denied to it, with a reason that says to ask the needle. Documents, exempt config files, files outside the project, Glob, `git status` and `git diff` stay allowed. Questions about the code go to `Explore`.
- **Agents run in the foreground.** A hook sets `run_in_background: false` on the main session's agent calls, so it makes no waiting calls.
- **A new needle per brief.** Each brief states a goal and goes to a new `cimosa:needle` with the previous report, not as a message to the same one. The coordinator commits after the review.
- **Test evidence comes from the needle's report.** In `full` a final message without the test command no longer blocks when the Stop hook's own test run passes.
- Measured on `c2-bug-ledger` in `full`, one run: Opus 0.53M tokens against 1.39M before the needle, total 1.35M against 1.53M.

## 0.4.0 (2026-12-09)

### Changed

- **The code is written by a Sonnet subagent.** The main session plans, briefs the new `cimosa:needle` agent and checks its work; the needle writes the code and the tests, runs the commands and commits. The main session can still edit documents, exempt config files and files outside the project; its other edits are denied. The reviewers are unchanged. This uses fewer tokens of the main model.
- In `lite` the reviewers read all the work of the branch since the main branch, committed or not; on the main branch, what is not pushed.
- When the same verdicts are missing twice in a row on an unchanged diff, the work closes marked as not validated instead of being blocked again.
- The session start notice names the Cimosa skills, and Claude no longer recommends plugins that your claude.ai account or the desktop app already provides.

### Added

- `/cimosa:plan-workflow` opens a visual preview of the plan in your browser before asking for your approval, showing the steps, the decisions and the risks, and which steps are done. `/cimosa:plan-preview off` turns it off for the project.

## 0.3.1 (2026-12-08)

### Changed

- `/cimosa:plan-workflow` keeps the research, the design and the plan of a feature together in `docs/plans/<topic>/`, unless your project already has a place for plans.
- The plan records your approval and which steps are done, so a new session can pick up the work where it stopped.

## 0.3.0 (2026-12-08)

First public release under the name Cimosa.

### Before you update

- **Context7 and Playwright are no longer included.** If you use them, install them separately: `claude plugin install context7@claude-plugins-official` and `claude plugin install playwright@claude-plugins-official`. When a new session starts, Claude tells you which recommended plugins are missing and offers to install them.
- **The GitHub MCP server is no longer included.** Claude can use the `gh` CLI with your own login instead.
- **If you used the plugin when it was called String**, rename the `.string/` folder of your projects to `.cimosa/`. The commands now start with `/cimosa:`.
- Claude Code 2.1.295 or later is needed for the security blocks to hold when a hook cannot run.

### New

- `/cimosa:release` can also publish: it shows the exact commands you configured and is told to wait for your yes.
- Destructive `gh` commands, such as deleting a repository or a release, are blocked.
- A [privacy policy](PRIVACY.md) and a [reference](docs/reference.md) with every rule, option and known limit.

### Changed

- In `full`, the checks and the review run only when the turn changed code. A question or a document edit no longer starts them.
- Editing `.cimosa/config.json` asks for your confirmation in `lite` too, because Cimosa runs the commands written there.
- In `full`, editing the agents in `.claude/agents/` asks for your confirmation.
- If files change while the checks run, the checks run once more and the new content needs its own review.

### Security

- The security hooks block the call when they cannot run, instead of letting it through.
- Destructive commands are recognized in more forms: on several lines, inside `sudo`, `if` or `eval`, after options with a value, with the full path of your home or project, and in the Monitor tool.
- Sensitive files are also protected when reached through a link or a path that starts with `~`, and from searches aimed at them, such as `.env*`.
- File names are passed to the formatter safely: a name can no longer run a command.
- Programs placed in a project, or named in the git configuration of an untracked nested repository, are no longer run when Cimosa calls git.
- The end-of-turn checks can no longer be skipped by changing directory, by a failing `git diff`, or by changes that the diff text does not show.

### Fixed

- Text that only mentions a blocked command, such as a Bash commit message or a file written with a heredoc, is no longer blocked.
