---
name: release
description: Prepare a release commit: checks, dependency audit, optional security audit, version and changelog. Never tags, pushes or publishes.
disable-model-invocation: true
---

# release

Follow the steps in order. This skill never tags, pushes or publishes.

0. Preflight: record `git rev-parse HEAD` and the level from `.string/config.json`. If the working tree is dirty, stop and ask the user to commit or stash.
1. Onboarding, only if `release` is missing from `.string/config.json`: detect the version file (`package.json`, `pyproject.toml`, `Cargo.toml`), `CHANGELOG.md` and existing e2e, property or audit scripts. Propose a `release` section (`checks`: extra commands, `steps`: release edits as sentences), confirm it with AskUserQuestion, then write it and preserve every other field.
2. Checks: run the `commands` lint, typecheck, architecture and test, then each `release.checks` entry in order. On the first failure stop and report the command and the tail of its output. Fix nothing in this skill.
3. Dependency audit, only with tools already present: `npm audit` if `package-lock.json` exists, `pip-audit` if installed. Never run `audit fix` and never install anything. Report the result.
4. Security audit: always ask with AskUserQuestion whether to run it and which profile: skip, quick, standard or deep. If run, Read `${CLAUDE_SKILL_DIR}/../security-audit/SKILL.md` and follow it, resolving its relative paths against that absolute directory. Summarize confirmed and needs_validation counts by severity and the path of `REPORT.md`. If any confirmed finding is high or critical, stop the release and recommend a normal fix task.
5. Apply `release.steps`: typically bump the version by editing the version file or `npm version <x> --no-git-tag-version`, and add a changelog entry from the commits since the last tag. Make no other edits and never write report files into the repository.
6. Commit only the version and changelog changes. The message states the version and ends with a trailer line `Security-Audit: skipped|quick|standard|deep (<confirmed> confirmed, <needs_validation> needs validation)`. No `Co-Authored-By` and no AI attribution. The commit does not bypass the review gate, which diffs against `baseSha`.
7. Final message: the check results with the test command and its full output (the Stop evidence rule requires it), the audit summary, the commit hash, and the exact commands the user runs next to tag, push and publish.
