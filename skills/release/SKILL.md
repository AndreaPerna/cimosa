---
name: release
description: "Guide a release from start to finish: checks, dependency audit, optional security audit, version and changelog, then the project's publish steps after your confirmation."
disable-model-invocation: true
---

# release

Follow the steps in order. Nothing is tagged, pushed or published before the user confirms step 8 in this run.

0. Preflight: record `git rev-parse HEAD` and the level from `.cimosa/config.json`. If the working tree is dirty, stop and ask the user to commit or stash.
1. Onboarding, only if `release` is missing from `.cimosa/config.json`: detect the version file (`package.json`, `pyproject.toml`, `Cargo.toml`, `.claude-plugin/plugin.json`), `CHANGELOG.md` and existing e2e, property or audit scripts. Propose a `release` section (`checks`: extra commands, `steps`: release edits as sentences, `publish`: what makes the release public, in order, as commands or sentences), confirm it with AskUserQuestion, then write it and preserve every other field.
2. Checks: run the `commands` lint, typecheck, architecture and test, then each `release.checks` entry in order. On the first failure stop and report the command and the tail of its output. Fix nothing in this skill.
3. Dependency audit, only with tools already present: `npm audit` if `package-lock.json` exists, `pip-audit` if installed. Never run `audit fix` and never install anything. Report the result.
4. Security audit: always ask with AskUserQuestion whether to run it and which profile: skip, quick, standard or deep. If run, Read `${CLAUDE_SKILL_DIR}/../security-audit/SKILL.md` and follow it, resolving its relative paths against that absolute directory. Summarize confirmed and needs_validation counts by severity and the path of `REPORT.md`. If any confirmed finding is high or critical, stop the release and recommend a normal fix task.
5. Apply `release.steps`: typically bump the version by editing the version file or `npm version <x> --no-git-tag-version`, and add a changelog entry from the commits since the last tag. Make no other edits and never write report files into the repository.
6. Commit only the version and changelog changes. The message states the version and ends with a trailer line `Security-Audit: skipped|quick|standard|deep (<confirmed> confirmed, <needs_validation> needs validation)`. No `Co-Authored-By` and no AI attribution. The commit does not bypass the review gate, which diffs against `baseSha`.
7. Level `full` only: run the `cimosa:review` skill on the current diff before publishing, because the Stop gate runs only at the end of the turn. On a FAIL stop the release.
8. Publish, only if `release.publish` is not empty: turn its entries into the exact commands, show them in order, say which one makes the release public, and ask with AskUserQuestion whether to publish now or stop here. An earlier approval, or the invocation of this skill, is not a yes. On a yes run them in order:
   - Stop at the first failure and report what is already public and what is not. Never force, skip a check or retry a different way.
   - If a hook blocks a command (for example `npm publish`), do not work around it: give it to the user to run and wait for their confirmation before the next one.
   - If a command that was not shown becomes necessary, ask again.
9. Final message: the check results with the test command and its full output (the Stop evidence rule requires it), the audit summary, the commit hash, what was published with its links, and the exact commands still left to the user.
