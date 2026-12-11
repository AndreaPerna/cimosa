---
name: test-first
description: Have the needle write a reproducing test before the code, get approval, then implement. Use for bug fixes and behavior changes.
---

# test-first

1. **Reproduce.** Brief the `cimosa:needle` subagent to write the smallest test that fails for the right reason (the bug, or the missing behavior). It runs it on the current code and shows that it fails with the expected message. Do not check it yourself.
2. **Approve.** Inside an approved `plan-workflow` plan, skip this: the plan's approval covers its tests, so go on to step 3. Otherwise show the test and the failing output from its report, then ask for approval with AskUserQuestion (not a plain text question).
3. **Implement:** launch a new needle with the approved test and the previous report, for the least code that makes it pass. Do not weaken, skip or special-case the test; a judge reviews the diff for that.
4. **Verify.** The needle's report gives the configured test command and its summary lines; do not run it yourself.
5. **Report.** The final message copies that command and those lines from the report. In `full` the end-of-work hook runs the tests anyway.

Keep existing tests intact. Change one only when the requirement changed, and say why.
