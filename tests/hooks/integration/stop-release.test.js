'use strict';
// The stop hook itself (run in process, stub runner, real git): a block that repeats with no progress, in the same stop chain on the same diff, is released as not validated.
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../../hooks/scripts/lib/state');
const { REVIEW_AGENT_TYPES } = require('../../../hooks/scripts/lib/review-agents');
const { makeStopProject, runStop } = require('../helpers');

const [judge, correctness, tests] = REVIEW_AGENT_TYPES;
const retry = { stop_hook_active: true };
const commands = (log) => ({ lint: log('lint'), typecheck: log('typecheck'), test: log('test') });

// A project and a runner whose failing checks can change between two stops.
function setup() {
  const p = makeStopProject(commands);
  const failing = new Set();
  const execute = async (command) => ({ status: [...failing].some((name) => command === p.log(name)) ? 1 : 0, output: 'stub output', timedOut: false });
  const stopOnce = async (input = {}) => (await runStop(p, { execute, input })).output;
  return { p, failing, stopOnce };
}

function seedFailing(p, failingTypes) {
  const { hash } = p.reviewSnapshot();
  for (const agentType of REVIEW_AGENT_TYPES) state.writeVerdict(p.stateDir, hash, agentType, { verdict: failingTypes.includes(agentType) ? 'FAIL' : 'PASS' });
}

test('RL-01 RL-02 the same command failing twice on the same diff releases as not validated; the first failure blocks even with a stop hook active; a new prompt blocks again', async () => {
  const { p, failing, stopOnce } = setup();
  p.edit();
  p.seed();
  failing.add('test');
  const baseShaBefore = state.readBaseSha(p.stateDir);
  assert.equal((await stopOnce(retry)).decision, 'block', 'the first failure blocks');
  const second = await stopOnce(retry);
  assert.equal(second.decision, undefined);
  assert.match(second.systemMessage, /NOT validated/);
  assert.match(second.systemMessage, /test command failed/);
  assert.ok(second.systemMessage.includes(p.log('test')), 'the message names the command');
  assert.equal(state.isDiffValidated(p.stateDir, p.diffHash()), false);
  assert.equal(state.areChecksGreen(p.stateDir, p.diffHash()), false);
  assert.equal(state.readBaseSha(p.stateDir), baseShaBefore);
  assert.equal((await stopOnce()).decision, 'block', 'after a new prompt');
});

test('RL-03 the same reviewers failing twice on the same diff release; the message names the reviewer; a new prompt blocks again', async () => {
  const { p, stopOnce } = setup();
  p.edit();
  seedFailing(p, [tests]);
  assert.match((await stopOnce(retry)).reason, /review round failed/);
  const second = await stopOnce(retry);
  assert.equal(second.decision, undefined);
  assert.match(second.systemMessage, /NOT validated/);
  assert.match(second.systemMessage, new RegExp(tests));
  assert.equal(state.isDiffValidated(p.stateDir, p.diffHash()), false);
  assert.equal(state.readEscapedHash(p.stateDir), null);
  assert.equal((await stopOnce()).decision, 'block', 'after a new prompt');
});

test('RL-04 a diff that changed between two failures of the same command blocks again', async () => {
  const { p, failing, stopOnce } = setup();
  p.edit();
  p.seed();
  failing.add('test');
  await stopOnce(retry);
  p.edit('more\n');
  assert.equal((await stopOnce(retry)).decision, 'block');
});

test('RL-05 a different command failing on the same diff blocks again, naming it', async () => {
  const { p, failing, stopOnce } = setup();
  p.edit();
  p.seed();
  failing.add('lint');
  await stopOnce(retry);
  failing.clear();
  failing.add('typecheck');
  const second = await stopOnce(retry);
  assert.equal(second.decision, 'block');
  assert.match(second.reason, /typecheck command failed/);
});

test('RL-06 a different set of reviewers failing on the same diff blocks again', async () => {
  const { p, stopOnce } = setup();
  p.edit();
  seedFailing(p, [tests]);
  await stopOnce(retry);
  seedFailing(p, [tests, correctness]);
  assert.equal((await stopOnce(retry)).decision, 'block');
});

test('RL-07 the same missing verdicts twice release as not validated, with baseSha unchanged; a new prompt blocks again', async () => {
  const { p, stopOnce } = setup();
  p.edit();
  const baseShaBefore = state.readBaseSha(p.stateDir);
  assert.match((await stopOnce(retry)).reason, /^No verdict/);
  const second = await stopOnce(retry);
  assert.equal(second.decision, undefined);
  assert.match(second.systemMessage, /NOT validated[\s\S]*No verdict/);
  assert.equal(state.isDiffValidated(p.stateDir, p.diffHash()), false);
  assert.equal(state.readBaseSha(p.stateDir), baseShaBefore);
  assert.match((await stopOnce()).reason, /^No verdict/);
});

test('RL-08 a diff that changed, or a set of missing verdicts that changed, blocks again', async () => {
  const { p, stopOnce } = setup();
  p.edit();
  await stopOnce(retry);
  p.edit('more\n');
  assert.match((await stopOnce(retry)).reason, /^No verdict/);
  state.writeVerdict(p.stateDir, p.reviewSnapshot().hash, judge, { verdict: 'PASS' });
  assert.match((await stopOnce(retry)).reason, /^No verdict/);
});

test('RL-09 a corrupt stored previous block counts as none: the stop blocks', async () => {
  const { p, failing, stopOnce } = setup();
  p.edit();
  p.seed();
  failing.add('test');
  await stopOnce(retry);
  const [recordName] = fs.readdirSync(p.stateDir).filter((name) => name.endsWith('stop-block.json'));
  assert.ok(recordName, 'the previous block must be stored in the state directory');
  fs.writeFileSync(path.join(p.stateDir, recordName), '{not json');
  assert.equal((await stopOnce(retry)).decision, 'block');
});
