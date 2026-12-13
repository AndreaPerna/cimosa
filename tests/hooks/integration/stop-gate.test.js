'use strict';
// The stop hook itself (run in process, stub runner, real git): the gate around reviewers that run, old state, and code changes after a validation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const subagentStart = require('../../../hooks/scripts/subagent-start');
const { recordVerdict } = require('../../../hooks/scripts/lib/verdicts');
const { REVIEW_AGENT_TYPES } = require('../../../hooks/scripts/lib/review-agents');
const { git, commitAll, makeStopProject, cloneStopProject, stubExecute, runStop, assertValidated, NO_VERDICT } = require('../helpers');

const stopWith = (p, runner, input) => runStop(p, { execute: runner.execute, input });
const backgroundTasks = () => REVIEW_AGENT_TYPES.map((agentType, index) => ({ id: `bg-${index}`, type: 'subagent', status: 'running', agent_type: agentType }));
// The reviewers start through the real start hook, which saves the hash of the current files.
const startedTasks = (p) => {
  const tasks = backgroundTasks();
  tasks.forEach((task) => subagentStart.run({ cwd: p.root, agent_id: task.id, agent_type: task.agent_type }, { cwd: p.root, env: p.env }));
  return tasks;
};
// Old state (0.1.0) cannot come from the current start hook: its agent hashes are written as that version did.
const oldKeyedTasks = (hash, p) => {
  const tasks = backgroundTasks();
  tasks.forEach((task) => state.writeAgentHash(p.stateDir, task.id, hash));
  return tasks;
};
const deliver = (p, index) => recordVerdict({ agent_id: `bg-${index}`, agent_type: REVIEW_AGENT_TYPES[index] }, 'CIMOSA-VERDICT: PASS', { cwd: p.root, env: p.env });

test('GT-19 state keyed by the whole diff (0.1.0) neither counts as a review nor lets a reviewer count as running, but validation of that diff is honoured', async () => {
  const p = makeStopProject();
  const runner = stubExecute();
  p.edit();
  const oldHash = p.diffHash();
  p.seed('PASS', oldHash);
  const tasks = oldKeyedTasks(oldHash, p);
  assert.match((await stopWith(p, runner)).output.reason, NO_VERDICT, 'old verdicts');
  assert.equal((await stopWith(p, runner, { background_tasks: tasks })).output.decision, 'block', 'old agent hashes');
  state.markDiffValidated(p.stateDir, oldHash);
  assertValidated(await stopWith(p, runner), 'old validation');
  p.write('NOTES.md');
  assert.match((await stopWith(p, runner)).output.reason, NO_VERDICT, 'old validation plus a document');
});

test('GT-10 the turn ends unvalidated while every missing reviewer runs on the current diff; the gate applies again when they finish', async () => {
  const p = makeStopProject();
  const runner = stubExecute();
  p.edit();
  const tasks = startedTasks(p);
  const hash = p.diffHash();
  const baseSha = state.readBaseSha(p.stateDir);
  git(p.root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'move HEAD');
  const assertUnvalidated = (output, label) => {
    assert.equal(output.decision, undefined, label);
    assert.match(output.systemMessage, /in progress[\s\S]*NOT validated/, label);
    assert.equal(state.isDiffValidated(p.stateDir, hash), false, label);
    assert.equal(state.readBaseSha(p.stateDir), baseSha, label);
    assert.equal(state.readEscapedHash(p.stateDir), null, label);
  };
  assertUnvalidated((await stopWith(p, runner, { background_tasks: tasks })).output, 'all running');
  deliver(p, 0);
  assertUnvalidated((await stopWith(p, runner, { background_tasks: tasks.slice(1) })).output, 'one finished');
  assert.match((await stopWith(p, runner, { background_tasks: [] })).output.reason, NO_VERDICT);
  deliver(p, 1);
  deliver(p, 2);
  assertValidated(await stopWith(p, runner, { background_tasks: [] }), 'all finished');
  assert.ok(state.isDiffValidated(p.stateDir, hash));
});

// Any code change after validation asks for a new review, also together with a document, uncommitted or committed: each combination on its own validated project.
const codeChanges = {
  'tracked file': (p) => p.edit('again\n'),
  'new file': (p) => p.write('src/other.js'),
  'reviewed new file': (p) => p.write('src/new file.js', 'two\n'),
  deletion: (p) => fs.rmSync(path.join(p.root, 'src', 'new file.js')),
  revert: (p) => fs.writeFileSync(path.join(p.root, 'a.txt'), 'a\n'),
};
// The validation by the stop is done once, on a template; each combination starts from its own copy of the validated files and state.
// The shared validatedTemplate is rebuilt by the next GT-14 test if the first one fails, so one cause can show as repeated failures.
let validatedTemplate;
async function validateTemplate() {
  const template = makeStopProject();
  template.edit();
  template.write('src/new file.js', 'one\n');
  template.seed();
  assertValidated(await stopWith(template, stubExecute()), 'code');
  return template;
}
for (const [name, change] of Object.entries(codeChanges)) {
  for (const isCommitted of [false, true]) {
    test(`GT-14 after validation, a code change (${name}) with a document asks for a new review, ${isCommitted ? 'committed' : 'uncommitted'}`, async () => {
      validatedTemplate ??= await validateTemplate();
      const p = cloneStopProject(validatedTemplate);
      const runner = stubExecute();
      assertValidated(await stopWith(p, runner), 'the copy is validated');
      assert.deepEqual(runner.calls, []);
      change(p);
      p.write('NOTES.md');
      if (isCommitted) commitAll(p.root, 'change');
      const result = await stopWith(p, runner);
      assert.equal(result.output?.decision, 'block');
      assert.match(result.output.reason, NO_VERDICT);
    });
  }
}
