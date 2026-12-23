'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeProject, runScript } = require('../helpers');

function assertInstructions(result, label) {
  assert.equal(result.status, 0, label);
  assert.equal(result.stderr, '', label);
  assert.match(result.stdout, /^If this session is working on code with cimosa, .*needle report.*reviewer finding.*approved or decided, including the approval of a reproducing test;.*plan\.md and the step in progress\..*never invent it, and never report as approved something the user did not approve\./, label);
}

test('pre-compact prints the summary instructions as plain text, exit 0, whatever the input, level or repository', () => {
  for (const options of [{ config: { level: 'lite' }, repo: true }, { config: { level: 'full' } }, {}]) {
    const cwd = makeProject(options);
    for (const input of [{ cwd, trigger: 'manual' }, '', 'not json']) {
      assertInstructions(runScript('pre-compact', input, { cwd }), JSON.stringify({ options, input }));
    }
  }
});
