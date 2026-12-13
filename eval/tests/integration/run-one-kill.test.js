'use strict';
// D6: the deadline is the existing timeoutMs argument of runOne; the child is the fake CLI in sleep mode, which never ends by itself.
// R5: the test checks that the run was killed and reported as a timeout, not how long it took.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildRunSandbox, runThroughFakeClaude, referenceDirectory } = require('../helpers');

test('a run that never ends is killed with its process tree and recorded as timeout, not solved', async () => {
  const result = await runThroughFakeClaude(buildRunSandbox(), { mode: 'sleep', reference: referenceDirectory, timeoutMs: 3000 });
  assert.equal(result.outcome.status, 'timeout');
  assert.equal(result.quality.solved, false);
  assert.equal(result.cost.resultEvents, 0);
  assert.ok(result.cost.tokens.output > 0, 'the main tokens come from the transcript when there is no result');
});
