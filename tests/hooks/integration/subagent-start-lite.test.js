'use strict';
// subagent-start at the lite level against real git, in process: the reviewers receive the work of the branch, and nothing is recorded.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const subagentStart = require('../../../hooks/scripts/subagent-start');
const { recordVerdict } = require('../../../hooks/scripts/lib/verdicts');
const { git, commitAll, makeTempDir, makeProject } = require('../helpers');

const judge = 'cimosa:anti-cheat-judge';

const edit = (root, text = 'edit\n') => fs.appendFileSync(path.join(root, 'a.txt'), text);
const commitEdit = (root, text) => {
  edit(root, text);
  commitAll(root, 'edit');
};
const injectedText = (root, env, agentId) => subagentStart.run({ cwd: root, agent_id: agentId, agent_type: judge }, { cwd: root, env }).hookSpecificOutput.additionalContext;

// The stored base is the first commit: at this level it never moves, so it must not be used.
function makeLiteRoot() {
  const root = makeProject({ repo: true, config: { level: 'lite', commands: {} } });
  git(root, 'branch', '-M', 'main');
  commitEdit(root, 'old work\n');
  return root;
}
const liteEnv = () => ({ CLAUDE_PLUGIN_DATA: makeTempDir() });

test('SA-04 lite: reviewers receive the work of the branch, committed or not, and nothing is recorded', () => {
  const root = makeLiteRoot();
  const env = liteEnv();
  git(root, 'switch', '-q', '-c', 'feature');
  commitEdit(root, 'branch work\n');
  edit(root, 'uncommitted work\n');
  const context = injectedText(root, env, 'l1');
  assert.match(context, /\+branch work\n\+uncommitted work/);
  assert.doesNotMatch(context, /\+old work/);
  const stateDir = state.resolveStateDir(root, env).dir;
  recordVerdict({ agent_id: 'l1', agent_type: judge }, 'CIMOSA-VERDICT: PASS', { cwd: root, env });
  for (const folder of ['agents', 'verdicts']) assert.equal(fs.existsSync(path.join(stateDir, folder)), false);
});

test('SA-05 lite: on the main branch reviewers receive what is not pushed, or not committed without a remote', () => {
  const root = makeLiteRoot();
  const env = liteEnv();
  assert.match(injectedText(root, env, 'clean'), /The diff is empty/);
  git(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  commitEdit(root, 'unpushed work\n');
  assert.match(injectedText(root, env, 'unpushed'), /\+unpushed work/);
  assert.doesNotMatch(injectedText(root, env, 'unpushed'), /\+old work/);
  git(root, 'update-ref', '-d', 'refs/remotes/origin/main');
  edit(root, 'uncommitted work\n');
  assert.match(injectedText(root, env, 'no-remote'), /\+uncommitted work/);
  assert.doesNotMatch(injectedText(root, env, 'no-remote'), /\+unpushed work/);
});

test('SA-06 lite: a project without commits is reviewed from its first file', () => {
  const root = makeTempDir();
  git(root, 'init', '-q');
  fs.writeFileSync(path.join(root, 'a.txt'), 'first file\n');
  assert.match(injectedText(root, liteEnv(), 'first'), /untracked: a\.txt\nfirst file/);
});

test('SA-07 lite: only the copy of the latest large change is kept', () => {
  const root = makeLiteRoot();
  const env = liteEnv();
  const diffsDir = state.getDiffsDir(state.resolveStateDir(root, env).dir);
  const listCopies = () => fs.readdirSync(diffsDir);
  edit(root, 'x'.repeat(10000));
  injectedText(root, env, 'big-1');
  const [first] = listCopies();
  injectedText(root, env, 'big-2');
  assert.deepEqual(listCopies(), [first]);
  edit(root, 'y'.repeat(10000));
  injectedText(root, env, 'big-3');
  assert.equal(listCopies().length, 1);
  assert.notEqual(listCopies()[0], first);
});
