# Privacy policy

Last updated: 8 December 2026

Cimosa is an open source plugin for Claude Code, maintained by Andrea Perna. It runs on your computer. This page explains which data it handles and where that data goes.

**In short:** the plugin sends us nothing. Your code, your conversations and your usage never reach the maintainer, and there are no accounts, analytics or advertising. Cimosa itself connects to no online service.

## What Cimosa stores on your computer

To know which changes were already checked and reviewed, Cimosa keeps a small state folder for each project. It contains:

- fingerprints (hashes) of your changes and the commit they start from;
- the verdicts of the reviewers;
- session and agent identifiers assigned by Claude Code, and the folders of the projects each session worked in;
- when a change is large, a copy of it for the reviewers to read. It can contain your source code. Files that Cimosa recognizes as sensitive, such as `.env`, are left out.

The copies of large changes are deleted when the work is validated in `full`, or at the next review in `lite`. The rest stays until you delete it. The folder is in the Claude Code plugin data directory, normally `~/.claude/plugins/data/`, and you can delete Cimosa's folder there at any time: Cimosa then starts from scratch.

Four features write more files, only when you use them:

- `/cimosa:plan-workflow` saves a page with a copy of your plan in the temporary folder of your system and opens it in your browser. The page loads and sends nothing. The next preview deletes the pages older than a day; `/cimosa:plan-preview off` stops making them.
- `/cimosa:study` writes the study into your project, in `docs/study/`, and saves a page of it in the temporary folder of your system, which it opens in your browser. The page loads and sends nothing; the next study deletes the pages older than a day. For a topic, Claude may search the web with its own WebSearch and WebFetch tools, under your Claude Code permissions: Cimosa sends nothing itself.
- `/cimosa:security-audit` saves its report on your computer, outside the project, by default in `~/security-audit-skill/`.
- If you set the `CIMOSA_EVAL_TELEMETRY` variable, Cimosa logs its own decisions to the local file you choose. The log is not sent anywhere.

## Other plugins and commands

To suggest the plugins that work well with it, Cimosa reads your Claude Code settings on your computer and checks which plugins and MCP servers are configured. It does not store or send what it reads.

The plugins it suggests (ponytail, Context7 and Playwright) are separate projects. They are installed only if you choose to, and each one follows its own terms: for example, Context7 receives the library names and questions that Claude looks up.

The commands you configure for your project, such as tests or releases, are yours: what they send depends on them.

## If you contact the project

Questions and reports go through [GitHub issues](https://github.com/AndreaPerna/cimosa/issues). Issues are public: do not include personal data, secrets or private code. The maintainer sees what you write and your GitHub profile, and uses them only to answer and to improve the project. You can edit your issue or ask for it to be removed.

## Changes

Changes to this policy are published in this file, and its history is public in the repository.
