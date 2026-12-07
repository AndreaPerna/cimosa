---
name: level
description: Set the cimosa rules level for this project (lite or full).
disable-model-invocation: true
argument-hint: "<lite|full>"
---

Set the level in `.cimosa/config.json` of the current project root. The requested level is: `$ARGUMENTS`

1. If the argument is not exactly `lite` or `full`, reply with an error naming the two valid values and stop. Do not touch any file.
2. If `.cimosa/config.json` does not exist, create it by copying `${CLAUDE_SKILL_DIR}/config.template.json` and then set `level` to the requested value.
3. Otherwise change only the `level` field. Leave every other field and the formatting of the file as they are.
4. In `full` the edit asks the user for confirmation: that is expected, the user just invoked this command.
5. Report the new level. Mention that `full` needs the `commands` and `testPaths` entries filled in, and that the hooks apply the level immediately; only the session start message is updated at the next session.
