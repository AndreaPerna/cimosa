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

## Test level

The shape is in the session context as `tests: <shape>, <level>`. Name the level in the needle's brief. Inside the level, the test stays the smallest that fails for the right reason.

- pyramid (default): a new behavior test is a unit test through the public API of the module that holds it. Integration only for the boundary itself (a query, HTTP wiring, a file format). End-to-end: very few, one per critical user flow.
- diamond: a new behavior test is an integration test through the module's real boundary, real collaborators (test or in-memory database), mocking only services outside the project. Unit only for logic with no collaborators (parsers, arithmetic, state machines, pure functions). End-to-end: few, one per user flow.

Suite targets, as the user chose: under pyramid the suite targets about 80% unit tests, and under diamond about 70% integration tests. They are guidance, and nobody measures them.

## Tied to behavior

Every test states a feature or a domain rule and fails only when that behavior changes, not on a refactor.

- Unit = a unit of behavior, through the public API; not one class or function.
- The test name states the rule ("an order over 100 has free shipping"), not the method.
- No direct tests of private helpers; they are exercised through the behavior they serve.
- Mocks only at external boundaries (network, third-party services, the clock), never between parts of the same module.
- Assert visible effects (output, state, errors, messages across a boundary), not which internal methods were called.
- Pure logic: the public function is the rule, so test it directly.

Keep existing tests intact. Change one only when the requirement changed, and say why.
