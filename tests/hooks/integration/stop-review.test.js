'use strict';
// What git decides for the review of a diff: which changes need one, and which leave a validated review valid.
// The gate itself runs on the real snapshot of the files; the verdict logic is in unit/gate-decision.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { findGateBlockReason } = require('../../../hooks/scripts/stop');
const { REVIEW_AGENT_TYPES } = require('../../../hooks/scripts/lib/review-agents');
const { git, commitAll, makeStopProject, NO_VERDICT } = require('../helpers');

test('GT-13 GT-14 GT-15 GT-16 a document neither adds a review nor replaces one and keeps the reviewers running, validated code or not, committed or not; every kind of code change asks for a new review', () => {
  const p = makeStopProject();
  const gate = (tasks = [], review = p.reviewSnapshot()) => findGateBlockReason({ stateDir: p.stateDir, review, snapshot: { hash: 'unused' } }, tasks);
  const commit = (message) => git(p.root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', message);

  p.write('NOTES.md');
  assert.equal(gate(), null, 'GT-15 a document alone needs no review');
  p.edit();
  p.write('src/new file.js', 'one\n');
  const reviewed = p.reviewSnapshot();
  assert.match(gate([], reviewed).reason, NO_VERDICT, 'GT-15 a document next to unreviewed code does not replace its review');

  const tasks = REVIEW_AGENT_TYPES.map((agentType, index) => ({ id: `bg-${index}`, type: 'subagent', status: 'running', agent_type: agentType }));
  tasks.forEach((task) => state.writeAgentHash(p.stateDir, task.id, reviewed.hash));
  assert.equal(gate(tasks, reviewed).kind, 'reviewRunning');
  p.write('docs/guide.md');
  assert.equal(gate(tasks).kind, 'reviewRunning', 'GT-16 a document written while the reviewers run keeps them running');

  p.seed('PASS', reviewed.hash);
  assert.equal(gate(), null, 'GT-13 validated code and an uncommitted document');
  commitAll(p.root, 'work');
  p.write('NOTES.md', 'more\n');
  assert.equal(gate(), null, 'GT-13 committed code and documents');

  p.write('src/second.js', 'two\n');
  p.write('src/third.js', 'three\n');
  p.seed();
  git(p.root, 'add', 'src/second.js');
  commit('part');
  p.write('docs/more.md');
  assert.equal(gate(), null, 'GT-13 partly committed validated code and a new document');

  commitAll(p.root, 'rest');
  state.writeBaseSha(p.stateDir, state.getHeadSha(p.root));
  p.write('docs/last.md');
  assert.equal(gate(), null, 'GT-13 a document after baseSha advanced');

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
  let review = p.reviewSnapshot();
  for (const [name, change] of Object.entries(changes)) {
    p.seed('PASS', review.hash);
    change();
    review = p.reviewSnapshot();
    assert.match(gate([], review).reason, NO_VERDICT, `GT-14 ${name}`);
  }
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
