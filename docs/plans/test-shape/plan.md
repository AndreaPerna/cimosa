Status: approved

# Plan: test shape

## Goal
Each project chooses a test shape (pyramid or diamond) in `.cimosa/config.json`, and cimosa uses it to pick the default level of every new test. Every test is tied to a feature or a domain rule, not to the implementation. The tests reviewer checks both.

## Decisions
- **D1 Shape per project** (S1, S4): a `testShape` key, `"pyramid"` or `"diamond"`. Instead: one shape for every project.
- **D2 Default pyramid** (S1, S2): absent key means `"pyramid"`, as the user chose. Instead: diamond, or no rule.
- **D3 Read by hooks, injected** (S1, S2): `loadConfig` validates the key with `pickTestShape` (warning and fallback, like `planPreview`), and session-start injects the shape. The coordinator must not read project files, so the injection is how it learns the shape and passes it to the needle and the reviewer. Instead: a key read only by skills, like `release`, which the coordinator could not see.
- **D4 Guidance plus review** (S2, S3): the shape is in the core rules, test-first, the needle brief, and the reviewer-tests brief. The reviewer gets the shape from the coordinator and never reads the config. Instead: a blocking hook, a test level in plan steps, or a reviewer that parses the config itself.
- **D5 Tests tied to behavior** (S3): every test states a feature or a domain rule through the public API. "Unit" means a unit of behavior. Mocks go only at external boundaries. In test-first and reviewer-tests, not in the core rules, as the user chose. Instead: no rule, or a line in the core rules too.
- **D6 Suite targets** (S5): a guidance target for the whole suite, as the user chose. Under pyramid, about 80% of the tests are unit tests. Under diamond, about 70% are integration tests. Nobody measures it. Since the reviewer sees only the diff, it flags only a diff that clearly pulls away from the target without a reason, for example mostly non-unit tests under pyramid. Instead: one 80% unit target for both shapes, or a script that counts tests by level.

## Risks
- **R1 Reviewer noise** (S3): reviewer-tests could flag sound tests whose level is debatable. To limit this, it flags only clear cases, using the worked examples in `design.md`, gives the right level or rule, and never counts the proportions of the suite. The D6 targets are guidance, applied to the diff only. Phrase tests only pin the wording, so the reviewer's judgment itself is not tested automatically.
- **R2 Context cap** (S2): `session-start.js` cuts the context at 1900 characters, and the warnings and plugin recommendations come after the core rules. To limit this, the shape line is a few words, and a test checks that the worst case (a bad `testShape` warning plus all plugins missing) still fits with the shape line and the warning intact.
- **R3 Upgrade signals** (S4): older plugin versions reject `testShape` in schema validation, and existing diamond-style projects start getting pyramid flags with no signal. To limit this, the CHANGELOG states the pyramid default and says to set `"testShape": "diamond"`.

## Acceptance criteria
- Absent `testShape` gives `"pyramid"` with no warning. `"diamond"` is kept. Any other value gives a warning that names both values, and falls back to `"pyramid"`.
- The schema accepts `testShape` with only those two values.
- The session-start text names the active shape and its default level, and in the worst case stays within 1900 characters with the shape line and the warning.
- test-first, cimosa-rules, review and reviewer-tests state the rules (shape, worked examples, tied to behavior). Each is pinned by a phrase test in `skills.test.js`.
- test-first and reviewer-tests state the suite targets: about 80% unit tests under pyramid and about 70% integration tests under diamond. Phrase tests pin both.
- `node --test tests/hooks` passes.

## Steps
- [x] **S1 testShape key** (config): schema and `loadConfig` accept and validate `testShape`.
  `schema/config.schema.json`: `testShape` enum `["pyramid","diamond"]`. `hooks/scripts/lib/config.js`: add `pickTestShape` and put it in `emptyConfig` and in the return value. Tests in `tests/hooks/config.test.js`: absent gives pyramid with no warning, diamond is kept, a bad value gives a warning naming both values and falls back to pyramid, and the schema has the entry. Check: `node --test tests/hooks`.
- [x] **S2 Inject the shape** (logic): session-start names the shape and its default level.
  `hooks/scripts/session-start.js`: build the shape line from `config.testShape` in `buildContext` (or in a small helper that `buildContext` calls). It is not part of the static `CORE_RULES`. Pyramid: "test shape pyramid: new tests are unit tests of the behavior by default". Diamond: "test shape diamond: new tests are integration tests through the real module boundary by default". Tests in `tests/hooks/session-start.test.js`: each shape, the absent key, and the worst-case length (R2). Check: `node --test tests/hooks`.
- [x] **S3 Skills and reviewer** (docs): the shape and the tied-to-behavior rule go in the skills and the reviewer.
  `skills/test-first/SKILL.md`: a "Test level" section and a "Tied to behavior" section, as in `design.md`. `skills/cimosa-rules/SKILL.md`: the needle brief names the test level. `skills/review/SKILL.md`: the reviewer-tests brief carries the test shape. `agents/reviewer-tests.md`: takes the shape from the brief (pyramid if absent), and flags a test clearly at the wrong level (with the worked examples) and a test tied to the implementation, giving the right level or rule. Phrase tests in `tests/hooks/skills.test.js`. Check: `node --test tests/hooks`.
- [x] **S5 Suite targets** (docs): test-first and reviewer-tests state the targets from D6.
  `skills/test-first/SKILL.md` "Test level": pyramid targets about 80% unit tests across the suite, and diamond about 70% integration tests. These are guidance targets, and nobody measures them. `agents/reviewer-tests.md`: flag a diff that clearly pulls away from the target without a reason. Phrase tests in `tests/hooks/skills.test.js`. Check: `node --test tests/hooks`.
- [ ] **S4 Docs and template** (docs): document the key.
  `docs/reference.md` (the example and the key list), `README.md` (the config example), `skills/level/config.template.json` (`"testShape": "pyramid"`). Check that `/cimosa:level` keeps keys it does not set. `CHANGELOG.md` (Unreleased): the new key, the pyramid default, the tied-to-behavior rule, and R3. Check: `node --test tests/hooks`, including the template/schema test (confirm it exists, or add it).
