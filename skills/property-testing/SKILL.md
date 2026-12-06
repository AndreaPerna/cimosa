---
name: property-testing
description: Property-based testing with Hypothesis (Python) or fast-check (JavaScript/TypeScript). Use when a function has invariants, round trips, or a large input space.
---

# property-testing

Use it for parsers, serializers, encoders, sorting or merging, state machines and arithmetic. Example tests still document concrete cases; add properties next to them, not instead.

1. State the property in one sentence: round trip (`decode(encode(x)) == x`), idempotence, invariant preserved, or agreement with a simple reference implementation.
2. Write generators that produce only valid inputs, and widen them on purpose: empty, boundary and unicode values.
3. Python: `hypothesis` with `@given(...)` and `strategies`. JavaScript/TypeScript: `fast-check` with `fc.assert(fc.property(...))`.
4. Keep failing seeds and shrunk counterexamples as plain example tests so the regression stays deterministic.
5. If the library is missing, add it as a development dependency and name it in the final report.
