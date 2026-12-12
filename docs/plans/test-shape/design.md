# Design: test shape

See `research.md` for the current state and `plan.md` for the decisions (D*), risks (R*) and steps (S*).

## What changes
Today cimosa says which *kind* of test to write: a failing test first, properties, browser flows. It does not say at which *level*, or what a test should be tied to. Two rules are added:
- Each project chooses a test shape, and cimosa uses it to pick the default level of every new test (D1, D2).
- Every test, in both shapes, is tied to a feature or to a domain rule, never to the implementation (D5).

## Config
New top-level key in `.cimosa/config.json`:

```json
{ "testShape": "pyramid" }
```

- Values: `"pyramid"` or `"diamond"`. Absent means `"pyramid"` (D2). A project that follows the testing trophy writes `"diamond"`.
- A wrong value gives a warning that names the two valid values, and falls back to `"pyramid"`, like `planPreview` (D3).
- Other `loadConfig` consumers, such as `plan-workflow/preview.js`, ignore the new field.
- The schema has `additionalProperties: false`, so a config with `testShape` fails schema validation in older plugin versions. The CHANGELOG says so (R3).

## The two shapes
| | pyramid (default) | diamond |
|---|---|---|
| Default level for a new behavior test | unit test of the behavior, through the public API of the module that holds it | integration test through the module's real boundary, with real collaborators (a test or in-memory database), mocking only services outside the project |
| Unit tests | the majority | only for logic with no collaborators (parsers, arithmetic, state machines, pure functions). For such logic the boundary is the function itself |
| Integration tests | only for the boundary itself (a query, HTTP wiring, a file format) | the majority |
| End-to-end tests | very few, one per critical user flow | few, one per user flow |

Both shapes keep "the smallest test that fails for the right reason". The shape picks the level, and inside that level the test stays as small as possible.

Worked examples, which also go in `reviewer-tests.md` (R1):
- A new rule in a pure price calculator: unit test in both shapes.
- A new filter in a repository query: under pyramid, a unit test on the service with the repository faked, plus one integration test of the query. Under diamond, one integration test through the service with the test database. Under diamond, a unit test with the repository mocked is flagged.
- A pure parser tested only through its HTTP endpoint: flagged under pyramid (it should be a unit test). Accepted under diamond.

## Tests tied to behavior (D5)
A test states a feature or a domain rule, and fails only when that behavior changes, not when the code is refactored.
- "Unit" means a unit of behavior, tested through the module's public API. It does not mean one class or one function.
- The test name says the rule ("an order over 100 has free shipping"), not the method (`test_calcShipping`).
- Private helpers and internal details are not tested directly. They are exercised through the behavior they serve.
- Mocks only go at external boundaries (network, third-party services, the clock), never between parts of the same module.
- Assertions check visible effects (output, state, errors, messages sent across a boundary), not which internal methods were called.
- Edge case: in pure logic the public function *is* the rule, so testing it directly is correct.

## Where the rules live (D3, D4)
- `session-start.js` builds a short shape line from `config.testShape` and adds it to the injected core rules. The coordinator must not read project files, so it gets the shape from there and names the test level in each needle brief and in the reviewer-tests brief (S2).
- `skills/test-first/SKILL.md` gets a "Test level" section (the shapes above) and a "Tied to behavior" section (D5). `skills/cimosa-rules/SKILL.md` adds the test level to the needle brief. `skills/review/SKILL.md` passes the shape to reviewer-tests (S3).
- `agents/reviewer-tests.md` takes the shape from its brief, pyramid if absent, and does not read the config. It flags (S3):
  - a new test clearly at a level the shape does not call for, per the worked examples, giving the right level. It never counts proportions;
  - a test tied to the implementation (a private helper tested directly, mocks between internal parts, assertions on internal calls), naming the rule it should state.

## Out of scope
No hook that blocks commits on test level. No coverage or proportion metrics. No third shape value (trophy is written `"diamond"`). No test level in `plan.md` steps. No core-rules line for D5.
