# Research: test shape (pyramid vs diamond)

## Request
Add a new specification: how cimosa configures test writing, and which test shape it follows (pyramid or diamond).

## Current state
- Nothing picks a test *level* (unit / integration / e2e) or a mix. Each skill picks a test *kind* from the type of work:
  - `skills/test-first/SKILL.md:8`: "the smallest test that fails for the right reason". It never names a level.
  - `skills/property-testing/SKILL.md:7`: properties for parsers, serializers, state machines and arithmetic, added next to example tests.
  - `skills/e2e-playwright/SKILL.md:3,9`: one browser test per user flow.
  - `skills/cimosa-rules/SKILL.md:14-15,22`: failing test first, the needle brief names the tests, "done means" checks are green.
  - `skills/plan-workflow/SKILL.md:18`: steps have a kind, which can be `test`, but no test level.
  - `agents/needle.md:19`: "Run the narrowest test first, then the project's test command."
  - `agents/reviewer-tests.md:11,13`: coverage, tests fail without the change, assertions, determinism, each spec rule exercised directly. This is the natural place to check test shape.
  - `hooks/scripts/session-start.js:21` (`CORE_RULES`): one line on test-first, property and browser tests, injected every session.
- "pyramid", "diamond" and "trophy" appear nowhere in the plugin.

## Config
- `.cimosa/config.json`, schema `schema/config.schema.json`. `additionalProperties: false` at top level, so a new key must go in the schema.
- Keys that concern tests today: `commands.test`, `testPaths` (globs), `release.checks`. There is no key for coverage or for the test mix.
- Precedent for a key that only skills read: `release` (not picked by `hooks/scripts/lib/config.js`; `tests/hooks/config.test.js:64` checks it is ignored without warnings). Precedent for a key that hooks read: `planPreview` (`pickPlanPreview`, test at `config.test.js:85-96`).
- Files a new key touches: the schema, `docs/reference.md` (example at ~:33-51 and the bullet list at :53-57), `README.md:52-61`, `skills/level/config.template.json`, `CHANGELOG.md`, and tests in `tests/hooks/config.test.js`, `skills.test.js` (phrases in SKILL.md files) and `session-start.test.js`.

## Plugin tests
`node --test tests/hooks` (node:test, no package.json). Release checks also run `node --test eval/tests`, `claude plugin validate .` and `node eval/smoke.js`.

## Background: the two shapes
- **Pyramid**: many fast unit tests, fewer integration tests, very few e2e tests. It suits libraries and pure logic (parsers, algorithms), where most behavior lives inside functions.
- **Diamond (or trophy)**: most tests are integration tests through real module boundaries (HTTP handler + database, component + store), with few unit tests (for dense logic only) and few e2e tests. It suits apps where bugs live in the wiring, and tests that survive refactors.
- Both agree on few e2e tests. The real difference is the default level for a new behavior test.
