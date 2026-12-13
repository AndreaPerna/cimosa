'use strict';
// recordVerdict against a real repository: the verdict goes under the hash saved when the agent started.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { recordVerdict } = require('../../../hooks/scripts/lib/verdicts');
const { findGateBlockReason } = require('../../../hooks/scripts/stop');
const { REVIEW_AGENT_TYPES } = require('../../../hooks/scripts/lib/review-agents');
const { makeTempDir, makeProject } = require('../helpers');

const judge = 'cimosa:anti-cheat-judge';

// One repository per level, shared: every case has its own data directory, so its state is its own.
const roots = {};

function makeCase(level = 'full') {
  roots[level] ??= makeProject({ repo: true, config: { level, commands: {} } });
  const root = roots[level];
  const env = { CLAUDE_PLUGIN_DATA: makeTempDir() };
  const stateDir = state.resolveStateDir(root, env).dir;
  const startHash = 'start-hash';
  return {
    root,
    stateDir,
    startHash,
    start: (agentId) => state.writeAgentHash(stateDir, agentId, startHash),
    record: (agentId, message, extra = { agent_type: judge }) => recordVerdict({ agent_id: agentId, ...extra }, message, { cwd: root, env }),
    verdict: () => state.readVerdict(stateDir, startHash, judge)?.verdict ?? null,
  };
}

test('VD-02 records the verdict under the hash saved at start, with the agent id', () => {
  const c = makeCase();
  c.start('a1');
  c.record('a1', 'Looks fine.\nCIMOSA-VERDICT: PASS');
  assert.equal(c.verdict(), 'PASS');
  assert.equal(state.readVerdict(c.stateDir, c.startHash, judge).agentId, 'a1');
});

test('VD-03 records nothing without a start record', () => {
  const c = makeCase();
  c.record('never-started', 'CIMOSA-VERDICT: PASS');
  assert.equal(fs.existsSync(path.join(c.stateDir, 'verdicts')), false);
});

test('VD-05 a later message never erases a verdict or turns a FAIL into a PASS', () => {
  const rows = [['PASS', 'Report delivered.', 'PASS'], ['FAIL', 'Report delivered.', 'FAIL'], ['FAIL', '', 'FAIL'], ['FAIL', 'CIMOSA-VERDICT: PASS', 'FAIL'], ['PASS', 'CIMOSA-VERDICT: FAIL', 'FAIL']];
  for (const [first, closing, expected] of rows) {
    const c = makeCase();
    c.start('a2');
    c.record('a2', `CIMOSA-VERDICT: ${first}`);
    c.record('a2', closing);
    assert.equal(c.verdict(), expected, `${first} then ${closing}`);
  }
});

test('VD-06 a new agent can replace the FAIL of an earlier agent on the same hash', () => {
  const c = makeCase();
  c.start('old');
  c.start('new');
  c.record('old', 'CIMOSA-VERDICT: FAIL');
  c.record('new', 'CIMOSA-VERDICT: PASS');
  assert.equal(c.verdict(), 'PASS');
});

test('VD-07 other agent types, a missing agent id and reports without a strict line record nothing', () => {
  const c = makeCase();
  c.start('a3');
  for (const agentType of ['general-purpose', 'cimosa:design-reviewer', undefined, null]) c.record('a3', 'CIMOSA-VERDICT: PASS', { agent_type: agentType });
  for (const message of ['CIMOSA-VERDICT: PASS extra', 'no verdict', undefined, 42]) c.record('a3', message);
  c.record(undefined, 'CIMOSA-VERDICT: PASS');
  assert.equal(fs.existsSync(path.join(c.stateDir, 'verdicts')), false);
});

test('VD-07 records nothing at the lite level or outside a repository', () => {
  const lite = makeCase('lite');
  lite.start('a4');
  lite.record('a4', 'CIMOSA-VERDICT: PASS');
  assert.equal(fs.existsSync(path.join(lite.stateDir, 'verdicts')), false);

  const outside = makeTempDir();
  const dataDir = makeTempDir();
  recordVerdict({ agent_id: 'a5', agent_type: judge }, 'CIMOSA-VERDICT: PASS', { cwd: outside, env: { CLAUDE_PLUGIN_DATA: dataDir } });
  assert.deepEqual(fs.readdirSync(dataDir), []);
});

test('VD-04 records the verdict of a delivered report, PASS or FAIL, under the hash saved at start', () => {
  for (const verdict of ['PASS', 'FAIL']) {
    const c = makeCase();
    c.start('h1');
    c.record('h1', `Report.\nCIMOSA-VERDICT: ${verdict}`);
    assert.equal(c.verdict(), verdict);
  }
});

test('GT-09 the gate counts verdicts delivered only through the handback, and not those for an older diff', () => {
  const c = makeCase();
  REVIEW_AGENT_TYPES.forEach((agentType, index) => {
    c.start(`h${index}`);
    c.record(`h${index}`, 'Fine.\nCIMOSA-VERDICT: PASS', { agent_type: agentType });
  });
  const tracking = (hash) => ({ stateDir: c.stateDir, review: { hash, isEmpty: false }, snapshot: { hash } });
  assert.equal(findGateBlockReason(tracking(c.startHash), []), null);
  assert.match(findGateBlockReason(tracking('newer-hash'), []).reason, /^No verdict/);
});
