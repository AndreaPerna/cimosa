---
name: e2e-playwright
description: End-to-end tests with the Playwright test agents (planner, generator, healer) and the Playwright MCP server. Use when a user flow needs browser-level coverage.
---

# e2e-playwright

1. **Plan.** Explore the running app with the Playwright MCP server, only on `localhost` / `127.0.0.1`, and list the user flows to cover. If its tools are missing, offer the user `claude plugin install playwright@claude-plugins-official`; without it, plan from the source and the test runs.
2. **Generate.** Write one test per flow in the project's E2E folder, using role and text locators and no fixed sleeps.
3. **Heal.** When a test fails, find out whether the app or the test is wrong. Fix the real cause; never delete assertions to get green.
4. **Protect existing tests.** Prefer adding new tests over changing old ones. In `full` the reviewers check every change to a test.
5. Run the configured test command and report it with its output, as in `cimosa:test-first`.
