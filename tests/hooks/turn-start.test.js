'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const state = require('../../hooks/scripts/lib/state');

const scriptsDirectory = path.join(__dirname, '..', '..', 'hooks', 'scripts');
const makeTempDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-turn-'));
const git = (root, ...args) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
const commitAll = (root) => {
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'x');
};
const write = (project, file, content = 'changed\n') => fs.writeFileSync(path.join(project.root, file), content);
const REVIEWERS = ['cimosa:anti-cheat-judge', 'cimosa:reviewer-correctness', 'cimosa:reviewer-tests'];

// The test command logs each run outside the project and fails while the flag file exists.
function makeProject() {
  const root = makeTempDirectory();
  const dataDir = makeTempDirectory();
  const tools = makeTempDirectory();
  const runLog = path.join(tools, 'runs.log');
  const failFlag = path.join(tools, 'fail');
  const tool = path.join(tools, 'tool.js');
  fs.writeFileSync(tool, `const fs = require('node:fs'); fs.appendFileSync(${JSON.stringify(runLog)}, 'x'); console.log('OUTPUT'); process.exit(fs.existsSync(${JSON.stringify(failFlag)}) ? 1 : 0);`);
  const testCommand = `node "${tool}"`;
  git(root, 'init', '-q');
  fs.mkdirSync(path.join(root, '.cimosa'));
  fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), JSON.stringify({ level: 'full', commands: { test: testCommand } }));
  fs.writeFileSync(path.join(root, 'a.js'), 'a\n');
  commitAll(root);
  const stateDir = state.resolveStateDir(root, { CLAUDE_PLUGIN_DATA: dataDir }).dir;
  state.writeBaseSha(stateDir, state.getHeadSha(root));
  return { root, dataDir, stateDir, runLog, failFlag, testCommand };
}

function runScript(project, script, input) {
  const result = spawnSync('node', [path.join(scriptsDirectory, script)], {
    input: JSON.stringify({ cwd: project.root, session_id: 's1', ...input }),
    env: { ...process.env, CLAUDE_PLUGIN_DATA: project.dataDir },
    encoding: 'utf8',
  });
  assert.deepEqual([result.status, result.stderr], [0, '']);
  return result.stdout ? JSON.parse(result.stdout) : null;
}

const prompt = (project, input) => assert.equal(runScript(project, 'turn-start.js', input), null);
const stop = (project, input) => runScript(project, 'stop.js', { last_assistant_message: `${project.testCommand}\nOUTPUT`, ...input });
const runCount = (project) => (fs.existsSync(project.runLog) ? fs.readFileSync(project.runLog, 'utf8').length : 0);
const passReview = (project) => {
  const { hash } = state.getReviewSnapshot(project.root, project.stateDir, []);
  for (const agentType of REVIEWERS) state.writeVerdict(project.stateDir, hash, agentType, { verdict: 'PASS' });
};
const assertOnlyWarns = (output) => {
  assert.equal(output?.decision, undefined);
  assert.match(output?.systemMessage || '', /NOT validated/);
};

test('a turn without changes runs nothing and only warns about pending work', () => {
  const project = makeProject();
  write(project, 'a.js');
  prompt(project);
  assertOnlyWarns(stop(project, { last_assistant_message: 'an answer' }));
  assert.equal(runCount(project), 0);
  assert.equal(state.isDiffValidated(project.stateDir, state.takeDiffSnapshot(project.root, project.stateDir).snapshot.hash), false);
});

test('a turn that writes only documents runs nothing, and is silent without other pending work', () => {
  const project = makeProject();
  prompt(project);
  write(project, 'HANDOFF.md');
  assert.equal(stop(project), null);
  write(project, 'a.js');
  prompt(project);
  write(project, 'HANDOFF.md', 'again\n');
  assertOnlyWarns(stop(project));
  assert.equal(runCount(project), 0);
});

test('a turn that changes code, agent instructions or the plugin config runs the checks', () => {
  for (const file of ['a.js', 'new.js', 'CLAUDE.md', '.editorconfig']) {
    const project = makeProject();
    prompt(project);
    write(project, file);
    stop(project);
    assert.equal(runCount(project), 1, file);
  }
  const project = makeProject();
  prompt(project);
  fs.appendFileSync(path.join(project.root, '.cimosa', 'config.json'), ' ');
  stop(project);
  assert.equal(runCount(project), 1, 'config');
});

test('committed changes of the turn are checked; committing earlier pending work is not a change', () => {
  const project = makeProject();
  prompt(project);
  write(project, 'a.js');
  commitAll(project.root);
  assert.equal(stop(project).decision, 'block');
  assert.equal(runCount(project), 1);

  const pending = makeProject();
  write(pending, 'a.js');
  prompt(pending);
  commitAll(pending.root);
  assertOnlyWarns(stop(pending));
  assert.equal(runCount(pending), 0);
});

test('pending work is checked whole at the next turn that changes code', () => {
  const project = makeProject();
  write(project, 'a.js');
  prompt(project);
  stop(project);
  prompt(project);
  write(project, 'b.js');
  passReview(project);
  assert.equal(stop(project), null);
  assert.equal(runCount(project), 1);
});

test('validated uncommitted work gives no warning after a later document edit', () => {
  const project = makeProject();
  prompt(project);
  write(project, 'a.js');
  passReview(project);
  assert.equal(stop(project), null);
  prompt(project);
  write(project, 'notes.md');
  assert.equal(stop(project), null);
  assert.equal(runCount(project), 1);
});

test('after a release on a repeated failure, questions do not run the checks again', () => {
  const project = makeProject();
  fs.writeFileSync(project.failFlag, '');
  prompt(project);
  write(project, 'a.js');
  assert.equal(stop(project).decision, 'block');
  assertOnlyWarns(stop(project, { stop_hook_active: true }));
  assert.equal(runCount(project), 2);
  prompt(project);
  assertOnlyWarns(stop(project));
  assertOnlyWarns(stop(project));
  assert.equal(runCount(project), 2);
});

test('a prompt that arrives before the turn is closed does not hide its changes', () => {
  const project = makeProject();
  prompt(project);
  write(project, 'a.js');
  prompt(project);
  assert.equal(stop(project).decision, 'block');
  prompt(project);
  assert.equal(stop(project).decision, 'block');
});

test('the turn stays open while a subagent is running', () => {
  const project = makeProject();
  prompt(project);
  assert.equal(stop(project, { background_tasks: [{ type: 'subagent', status: 'running', id: 'x', agent_type: 'other' }] }), null);
  write(project, 'a.js');
  prompt(project);
  assert.equal(stop(project).decision, 'block');
  assert.equal(runCount(project), 1);
});

test('each session has its own turn, and without a recorded turn the checks run', () => {
  const project = makeProject();
  write(project, 'a.js');
  prompt(project, { session_id: 's2' });
  assert.equal(stop(project).decision, 'block');
  assertOnlyWarns(stop(project, { session_id: 's2' }));
  assert.equal(stop(project, { session_id: undefined }).decision, 'block');
});

test('an unknown or unreachable baseSha never skips the checks', () => {
  for (const breakBase of [
    (project) => fs.rmSync(path.join(project.stateDir, 'base-sha')),
    (project) => state.writeBaseSha(project.stateDir, 'f'.repeat(40)),
  ]) {
    const project = makeProject();
    write(project, 'a.js');
    breakBase(project);
    runScript(project, 'turn-start.js');
    assert.equal(stop(project).decision, 'block');
    assert.equal(runCount(project), 1);
  }
});

test('the prompt records a starting point when there is none, so later commits are reviewed', () => {
  const project = makeProject();
  fs.rmSync(path.join(project.stateDir, 'base-sha'));
  const head = state.getHeadSha(project.root);
  prompt(project);
  assert.equal(state.readBaseSha(project.stateDir), head);
  write(project, 'a.js');
  commitAll(project.root);
  assert.match(stop(project).reason, /No verdict/);
});

test('moving to another directory does not leave the project of the turn unchecked', () => {
  const project = makeProject();
  const elsewhere = makeTempDirectory();
  prompt(project);
  write(project, 'a.js');
  const output = stop(project, { cwd: elsewhere });
  assert.equal(output.decision, 'block');
  assert.ok(output.reason.includes(path.basename(project.root)));
  assert.equal(runCount(project), 1);
  passReview(project);
  assert.equal(stop(project, { cwd: elsewhere }), null);

  prompt(project, { cwd: elsewhere });
  write(project, 'b.js');
  assert.equal(stop(project, { cwd: elsewhere }).decision, 'block');
  assert.equal(runCount(project), 2);
});

test('a project entered during the turn is checked too, and a removed one is ignored', () => {
  const first = makeProject();
  const second = { ...makeProject(), dataDir: first.dataDir };
  second.stateDir = state.resolveStateDir(second.root, { CLAUDE_PLUGIN_DATA: first.dataDir }).dir;
  state.writeBaseSha(second.stateDir, state.getHeadSha(second.root));
  prompt(first);
  write(second, 'a.js');
  assert.equal(stop(second).decision, 'block');
  assert.deepEqual([runCount(first), runCount(second)], [0, 1]);
  fs.rmSync(first.root, { recursive: true, force: true });
  passReview(second);
  assert.equal(stop(second), null);
});
