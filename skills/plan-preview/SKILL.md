---
name: plan-preview
description: Turn the visual preview of plans on or off for this project.
disable-model-invocation: true
argument-hint: "<on|off>"
---

Set `planPreview` in `.cimosa/config.json` of the current project root. The requested value is: `$ARGUMENTS`

1. If the argument is not exactly `on` or `off`, reply with an error naming the two valid values and stop. Do not touch any file.
2. If `.cimosa/config.json` does not exist: with `on` there is nothing to change, because the preview is on by default, so say so and stop. With `off` create it with exactly `{ "level": "lite", "planPreview": false }` and go to step 4.
3. Set only the `planPreview` field, adding it if missing: `true` for `on`, `false` for `off`. Leave every other field and the formatting of the file as they are.
4. The edit asks the user for confirmation: that is expected, the user just invoked this command.
5. Report the new value. It applies from the next plan.
