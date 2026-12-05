---
name: test-first
description: Write a reproducing test before the code, get approval, then implement. Use for bug fixes and behavior changes.
---

# test-first

1. **Reproduce.** Write the smallest test that fails for the right reason (the bug, or the missing behavior). Run it and confirm it fails with the expected message.
2. **Approve.** Show the test and its failing output, then ask for approval with AskUserQuestion (not a plain text question). In `full`, edits to test files already ask for confirmation; that is expected.
3. **Implement** the least code that makes it pass. Do not weaken, skip or special-case the test; a judge reviews the diff for that.
4. **Verify.** Run the configured test command.
5. **Report.** The final message names the test command exactly as configured and includes its output. In `full` the end-of-work hook requires both.

Keep existing tests intact. Change one only when the requirement changed, and say why.
