# Privacy policy

Last updated: 8 December 2026

Cimosa is an open source plugin for Claude Code, maintained by Andrea Perna. It runs on your computer. This page explains which data it handles and where that data goes.

**In short:** the plugin sends us nothing. Your code, your conversations and your usage never reach the maintainer, and there are no accounts, analytics or advertising. Cimosa includes two optional tools that can connect to the internet, described below.

## What Cimosa stores on your computer

To know which changes were already checked and reviewed, Cimosa keeps a small state folder for each project. It contains:

- fingerprints (hashes) of your changes and the commit they start from;
- the verdicts of the reviewers;
- session and agent identifiers assigned by Claude Code;
- when a change is large, a copy of it for the reviewers to read. It can contain your source code. Files that Cimosa recognizes as sensitive, such as `.env`, are left out.

The copies of large changes are deleted when the work is validated. The rest stays until you delete it. The folder is in the Claude Code plugin data directory, normally `~/.claude/plugins/data/`, and you can delete Cimosa's folder there at any time: Cimosa then starts from scratch.

Two features write more files, only when you use them:

- `/cimosa:security-audit` saves its report on your computer, outside the project, by default in `~/security-audit-skill/`.
- If you set the `CIMOSA_EVAL_TELEMETRY` variable, Cimosa logs its own decisions to the local file you choose. The log is not sent anywhere.

## Optional tools that use the internet

Cimosa adds two tools to Claude Code. What they send goes directly from your computer to the service, never through us.

| Tool or service | When it is used | What it can receive |
|---|---|---|
| Context7, by Upstash | When Claude looks up library documentation | The library name and the question |
| npm registry | When the two tools are downloaded | A normal package download request |
| Playwright browser | When Claude tests a web page | The pages it opens; Cimosa configures it for local addresses |

Like any internet service, they can also see your IP address. Each one uses and keeps data under its own terms: [Upstash](https://upstash.com/trust/privacy.pdf), [npm](https://docs.npmjs.com/policies/privacy).

You can turn off either tool with `/mcp`: the rest of Cimosa keeps working.

The commands you configure for your project, such as tests or releases, are yours: what they send depends on them.

## If you contact the project

Questions and reports go through [GitHub issues](https://github.com/AndreaPerna/cimosa/issues). Issues are public: do not include personal data, secrets or private code. The maintainer sees what you write and your GitHub profile, and uses them only to answer and to improve the project. You can edit your issue or ask for it to be removed.

## Changes

Changes to this policy are published in this file, and its history is public in the repository.
