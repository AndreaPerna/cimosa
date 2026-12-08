# Order import: steps without shared state

`src/index.js` exports `runPipeline(text, options)`: it reads a text with orders and returns `{ records, summary, errors, aborted, output }`. The work is split into steps that all read and change one context object, `ctx`. Nobody can tell what a step needs or touches, and no step can be tested alone. This refactoring removes the shared context. It does not change what `runPipeline` does.

## What must not change

`runPipeline` keeps its arguments, its results and its errors, for every input and option: the same records in the same order, the same summary, the same output text, the same errors in the same order, the same calls to `onError`. Where this document says nothing, the current code is the reference. `runPipeline` still does not change its arguments.

## The new contract of a step

A step is a function `step(value, options)` that returns `{ value, errors }`:

- The first argument is the `value` returned by the step before. The first step gets the text.
- `options` is the object returned by `readOptions` of `src/options.js`.
- The returned `value` is what the next step gets, and nothing else reaches it: anything that a later step needs travels in the value.
- `errors` are the errors found by this step, in the order in which they are reported today, or an empty array. An error is `{ code, line, message }`, as today.
- A step changes neither its arguments nor anything they contain, keeps nothing between two calls, and does not call `onError`. The same arguments always give the same result.

`src/steps/index.js` still exports `INPUT_STEPS` and `OUTPUT_STEPS`, with the same steps in the same order, each in its own file and with its own name. The value of the last input step has at least `records`, the accepted records. The value of the last output step is exactly `{ records, summary, output }`.

The pipeline runs the steps, collects the errors, calls `onError` and decides when to stop.

## Stages

1. The input steps follow the new contract. The output steps still use the context, and the pipeline connects the two parts.
2. The output steps follow it too. `src/context.js` is deleted and nothing named `ctx` is left in `src/`.
