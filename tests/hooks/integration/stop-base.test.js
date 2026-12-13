'use strict';
// The stop hook when the starting point (baseSha) is lost or missing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const stop = require('../../../hooks/scripts/stop');
const { makeStopProject, runStop } = require('../helpers');


test('SC-10 a lost baseSha is realigned after the checks, with a warning that the commits since were not reviewed', async () => {
  const p = makeStopProject((log) => ({ lint: log('lint') }));
  state.writeBaseSha(p.stateDir, 'f'.repeat(40));
  p.seed();
  const result = await runStop(p);
  assert.match(result.output.systemMessage, /starting point[\s\S]*NOT reviewed/);
  assert.match(result.stderr, /unreachable/);
  assert.deepEqual(p.runs(), ['lint']);
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
});

test('SC-11 without baseSha the checks run on the diff against HEAD and a failing one says so', async () => {
  const p = makeStopProject((log) => ({ lint: `${log('lint')} && exit 1` }));
  p.edit();
  fs.rmSync(path.join(p.stateDir, 'base-sha'));
  const blocked = await stop.decideProject({ cwd: p.root }, p.root, p.env);
  assert.equal(blocked.decision, 'block');
  assert.match(blocked.reason, /lint command failed[\s\S]*Warning: baseSha is missing/);
  assert.deepEqual(p.runs(), ['lint']);
});
