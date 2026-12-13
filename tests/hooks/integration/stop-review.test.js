'use strict';
// What git decides for the review of a diff: which changes need one, and which leave a validated review valid.
// The gate itself runs on the real snapshot of the files; the verdict logic is in unit/gate-decision.test.js.
// ORDER: the GT tests share one repository advanced from test to test and run in the order written; the EX test has its own repository.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { findGateBlockReason } = require('../../../hooks/scripts/stop');
const { REVIEW_AGENT_TYPES } = require('../../../hooks/scripts/lib/review-agents');
const { git, commitAll, makeStopProject, NO_VERDICT } = require('../helpers');

// One repository advanced through the tests below, which run in order.
const p = makeStopProject();
const gate = (tasks = [], review = p.reviewSnapshot()) => findGateBlockReason({ stateDir: p.stateDir, review, snapshot: { hash: 'unused' } }, tasks);
const commit = (message) => git(p.root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', message);
let reviewed; // the review snapshot of the code written by the first test
let tasks; // the three reviewers running on it

test('GT-15 a document alone needs no review, and next to unreviewed code it does not replace the review', () => {
  p.write('NOTES.md');
  assert.equal(gate(), null);
  p.edit();
  p.write('src/new file.js', 'one\n');
  reviewed = p.reviewSnapshot();
  assert.match(gate([], reviewed).reason, NO_VERDICT);
});

test('GT-16 a document written while the reviewers run keeps them running', () => {
  assert.ok(reviewed, 'the GT-15 test above did not finish');
  tasks = REVIEW_AGENT_TYPES.map((agentType, index) => ({ id: `bg-${index}`, type: 'subagent', status: 'running', agent_type: agentType }));
  tasks.forEach((task) => state.writeAgentHash(p.stateDir, task.id, reviewed.hash));
  assert.equal(gate(tasks, reviewed).kind, 'reviewRunning');
  p.write('docs/guide.md');
  assert.equal(gate(tasks).kind, 'reviewRunning');
});

test('GT-13 a document after validated code, uncommitted or committed, asks for no new review', () => {
  assert.ok(reviewed, 'the GT-15 test above did not finish');
  p.seed('PASS', reviewed.hash);
  assert.equal(gate(), null, 'validated code and an uncommitted document');
  commitAll(p.root, 'work');
  p.write('NOTES.md', 'more\n');
  assert.equal(gate(), null, 'committed code and documents');
});

test('GT-13 a document after partly committed validated code asks for no new review', () => {
  p.write('src/second.js', 'two\n');
  p.write('src/third.js', 'three\n');
  p.seed();
  git(p.root, 'add', 'src/second.js');
  commit('part');
  p.write('docs/more.md');
  assert.equal(gate(), null);
});

test('GT-13 a document after baseSha advanced asks for no new review', () => {
  commitAll(p.root, 'rest');
  state.writeBaseSha(p.stateDir, state.getHeadSha(p.root));
  p.write('docs/last.md');
  assert.equal(gate(), null);
});

const changes = {
  'tracked file': () => p.edit('again\n'),
  'new file': () => p.write('src/other.js'),
  'reviewed new file': () => p.write('src/other.js', 'two\n'),
  deletion: () => fs.rmSync(path.join(p.root, 'src', 'second.js')),
  revert: () => fs.writeFileSync(path.join(p.root, 'a.txt'), 'a\n'),
  'with a document, committed': () => {
    p.write('NOTES.md', 'z\n');
    p.write('src/c.js');
    commitAll(p.root, 'change');
  },
};
let review;
for (const [name, change] of Object.entries(changes)) {
  test(`GT-14 after validation, a code change (${name}) asks for a new review`, () => {
    review ??= p.reviewSnapshot();
    p.seed('PASS', review.hash);
    change();
    review = p.reviewSnapshot();
    assert.match(gate([], review).reason, NO_VERDICT);
  });
}

// The paths of the old stop test, each written next to an exempt config change into a real repository: the real git snapshot says whether a review is needed.
test('EX-03 a change to any path that is not exempt, next to an exempt one, makes the review of the real snapshot non-empty', () => {
  const p = makeStopProject();
  p.touchConfig();
  assert.equal(p.reviewSnapshot().isEmpty, true, 'the exempt change alone');
  const files = [
    'src/index.js', '.gitignore', '.gitattributes', 'package.json', '.mcp.json', '.claude/settings.json', '.vscode/settings.json', '.vscode/tasks.json', '.prettierrc', '.prettierrc.json',
    'sub/.cimosa/config.json', 'sub/.vscode/extensions.json', '.editorconfig.js', '.editorconfig/run.js', '.env',
  ];
  for (const file of files) {
    p.write(file, '');
    assert.equal(p.reviewSnapshot().isEmpty, false, file);
    fs.rmSync(path.join(p.root, file));
  }
  assert.equal(p.reviewSnapshot().isEmpty, true, 'back to the exempt change alone');
});

test('EX-01 EX-03 EX-04 EX-05 EX-07 the review of a diff is empty for exempt changes only, however they are made', () => {
  const p = makeStopProject();
  const isEmpty = () => p.reviewSnapshot().isEmpty;
  const baseHere = () => state.writeBaseSha(p.stateDir, state.getHeadSha(p.root));

  p.touchConfig();
  assert.equal(isEmpty(), true, 'tracked');
  ['.vscode/extensions.json', '.editorconfig', '.prettierignore', 'città x/.editorconfig'].forEach((file) => p.write(file));
  assert.equal(isEmpty(), true, 'untracked');
  commitAll(p.root, 'config');
  assert.equal(isEmpty(), true, 'committed');
  baseHere();
  p.write('sub dir/.prettierignore');
  commitAll(p.root, 'add');
  baseHere();
  fs.rmSync(path.join(p.root, 'sub dir', '.prettierignore'));
  assert.equal(isEmpty(), true, 'deleted');

  p.write('.env', 'SECRET=1');
  assert.equal(isEmpty(), false, 'sensitive file');
  fs.rmSync(path.join(p.root, '.env'));

  p.write('server.key', 'a');
  commitAll(p.root, 'key');
  baseHere();
  p.write('server.key', 'b');
  p.touchConfig();
  assert.equal(isEmpty(), false, 'tracked sensitive file next to an exempt one');
  git(p.root, 'checkout', '--', 'server.key');
  assert.equal(isEmpty(), true);

  fs.mkdirSync(path.join(p.root, 'b'));
  git(p.root, 'mv', 'a.txt', 'b/.prettierignore');
  assert.equal(isEmpty(), false, 'source renamed to an exempt name');
  commitAll(p.root, 'rename');
  assert.equal(isEmpty(), false, 'committed rename');

  state.writeBaseSha(p.stateDir, 'f'.repeat(40));
  assert.equal(isEmpty(), false, 'unreachable baseSha');
});
