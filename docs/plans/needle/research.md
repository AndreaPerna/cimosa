# Needle: research

## Goal

Opus, the main session, stops writing files. A Sonnet subagent, `cimosa:needle`, does all the writing. Opus launches both the needle and the reviewers. The aim is fewer tokens, above all on Opus.

## Evidence from the token pilot

From `docs/plans/token-usage/results.md`: three tasks, one run each, Opus 5.5, all solved.

| Config | Total per solved task | On Opus | On Sonnet | Largest Opus context |
|---|---|---|---|---|
| Cimosa `full` | 2.37M | 1.96M | 0.41M (reviewers) | 65,000-100,000 |
| Synapsys (Sonnet writer) | 1.34M | 0.17M | 1.18M | 22,000-31,000 |

- About 90% of every total is cache reads: context read again in every call. A smaller Opus context saves in every later call.
- Shell output costs 190,000-300,000 tokens per run in sessions where Opus runs the commands. With a needle it stays in the needle's context.
- The Synapsys total is lower by about 16% only, because the writer reads the files again. The large change is the split by model.
- One run per task: these numbers have no measured spread.

## How Cimosa works today

- **Rule "one writer".** `skills/cimosa-rules/SKILL.md` and the session start context (`hooks/scripts/session-start.js`, `CORE_RULES`) say: "One writer. Subagents only research and review; they never edit." The needle inverts it: the needle is the only writer, the main session does not edit.
- **Agents.** `agents/*.md`: `anti-cheat-judge`, `reviewer-correctness`, `reviewer-tests`, `design-reviewer`, all read-only, `model: sonnet`, with `tools` and `disallowedTools` in the frontmatter.
- **Telling the main session from a subagent.** Hook input has `agent_type` and `agent_id` only for subagents. `pre-file.js` already uses this: a caller without `agent_type` is treated as the main session.
- **File hook.** `pre-file.js` (Read, Edit, Write, MultiEdit, NotebookEdit, Grep, Glob): denies sensitive files and the plugin state, asks for `.cimosa/config.json`, and in `full` for the plugin directory, Claude settings and agent files. It applies to subagents too. The edits of test files are asked through the permission rules, also for subagents.
- **Shell hook.** `pre-bash.js` denies destructive commands, publish, AI attribution and the plugin data directory, for everyone. Opus can still write files from the shell; the hook does not know who writes.
- **Review.** `SubagentStart` and `SubagentStop` match only the three reviewers. The review gate diffs the work tree against `baseSha`, whoever wrote it. The Stop hook runs at the end of the main turn and waits while a subagent is running (`stop.js`, lines 51-54), so the needle's work is checked like Opus's work.
- **Post edit.** `post-edit.js` runs the formatter after Edit and Write, whoever made them.
- **Subagents do not launch subagents.** Synapsys's writer has `disallowedTools: Agent`. Opus launches both the needle and the reviewers.

## Synapsys as a model

`neuron.md`: "Implement the assigned coherent change minimally, preserve existing behavior, and verify it with the narrowest relevant checks. Escalate design or scope decisions rather than making them." `model: sonnet`, `disallowedTools: Agent`. In the pilot one neuron launch per prompt did all the work; Cortex kept a 22,000-31,000 token context.

## Continuing a subagent

In this Claude Code (2.1.336) the Agent tool returns an agent id and says to continue the agent with `SendMessage` to that id; this session used it. Whether the continued agent keeps its whole context, and whether it works in `claude -p` runs, is checked in the measured run.

## Open questions

1. Is the rule enforced by a hook (main session denied Edit and Write) or only written in the rules?
2. Is the needle on by default, or opt-in in `.cimosa/config.json`?
3. Who runs the tests and the commit: the needle, or Opus?
4. One needle per task, continued with messages, or a new needle for each piece of work?
5. Which levels: `lite`, `full`, or both?
6. How to measure it: runs on the pilot tasks against `full` of the pilot.

Answers from the interview are in `design.md`, "Decisions taken with the user".
