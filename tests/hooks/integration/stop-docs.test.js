'use strict';
// The stop hook itself (run in process, stub runner, real git): documents next to validated, unreviewed and running-reviewed code.
const test = require('node:test');
const assert = require('node:assert/strict');
const state = require('../../../hooks/scripts/lib/state');
const { REVIEW_AGENT_TYPES } = require('../../../hooks/scripts/lib/review-agents');
const subagentStart = require('../../../hooks/scripts/subagent-start');
const { recordVerdict } = require('../../../hooks/scripts/lib/verdicts');
const { commitAll, makeStopProject, stubExecute, runStop, assertValidated, NO_VERDICT } = require('../helpers');

const stopWith = (p, runner, input) => runStop(p, { execute: runner.execute, input });
// The reviewers start through the real start hook, which saves the hash of the current files.
const startedTasks = (p) => {
  const tasks = REVIEW_AGENT_TYPES.map((agentType, index) => ({ id: `bg-${index}`, type: 'subagent', status: 'running', agent_type: agentType }));
  tasks.forEach((task) => subagentStart.run({ cwd: p.root, agent_id: task.id, agent_type: task.agent_type }, { cwd: p.root, env: p.env }));
  return tasks;
};

// A stop on the current files must be silent and leave the whole-diff hash validated: a document after validated code is checked again, not reviewed again.
async function assertStopValidates(p, runner, label) {
  const hash = p.diffHash();
  assertValidated(await stopWith(p, runner), label);
  assert.ok(state.isDiffValidated(p.stateDir, hash), label);
}

test('GT-13 a document after validated code, uncommitted, committed or after baseSha advanced, is validated by the stop with no new review', async () => {
  const p = makeStopProject();
  const runner = stubExecute();
  p.edit();
  p.write('src/new file.js', 'one\n');
  p.seed();
  await assertStopValidates(p, runner, 'code');
  p.write('docs/guide.md');
  await assertStopValidates(p, runner, 'uncommitted');
  p.write('docs/guide.md', 'more\n');
  commitAll(p.root, 'work');
  p.write('NOTES.md');
  await assertStopValidates(p, runner, 'committed');
  p.write('docs/guide.md', 'after baseSha advanced\n');
  await assertStopValidates(p, runner, 'after advance');
});

test('GT-13 a document after partly committed validated code is validated by the stop with no new review', async () => {
  const p = makeStopProject();
  const runner = stubExecute();
  p.edit();
  commitAll(p.root, 'work');
  p.write('src/b.js');
  p.seed();
  await assertStopValidates(p, runner, 'partly committed code');
  p.write('NOTES.md');
  await assertStopValidates(p, runner, 'document after partly committed code');
});

test('GT-15 a document alone is validated by the stop; next to unreviewed code it does not replace the review', async () => {
  const p = makeStopProject();
  const runner = stubExecute();
  p.write('NOTES.md');
  await assertStopValidates(p, runner, 'document');
  p.edit();
  p.write('NOTES.md', 'more\n');
  const { output } = await stopWith(p, runner);
  assert.equal(output?.decision, 'block');
  assert.match(output.reason, NO_VERDICT);
});

test('GT-16 a document written while the reviewers run keeps them running and their verdicts valid', async () => {
  const p = makeStopProject();
  const runner = stubExecute();
  p.edit();
  const tasks = startedTasks(p);
  p.write('docs/guide.md');
  assert.match((await stopWith(p, runner, { background_tasks: tasks })).output.systemMessage, /in progress/);
  REVIEW_AGENT_TYPES.forEach((agentType, index) => recordVerdict({ agent_id: `bg-${index}`, agent_type: agentType }, 'CIMOSA-VERDICT: PASS', { cwd: p.root, env: p.env }));
  p.write('docs/guide.md', 'more\n');
  await assertStopValidates(p, runner, 'after the verdicts and another document');
});
