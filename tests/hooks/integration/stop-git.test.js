'use strict';
// The stop hook run in process against real git: only what depends on what git says about the files.
// The decisions that need no repository are in unit/gate-decision.test.js and unit/stop-checks.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const stop = require('../../../hooks/scripts/stop');
const { REVIEW_AGENT_TYPES } = require('../../../hooks/scripts/lib/review-agents');
const { makeTempDir, git, commitAll, makeProject, seedBaseSha } = require('../helpers');

const NO_VERDICT = /^No verdict for the current diff/;
const defaultCommands = (log) => ({ lint: log('lint'), test: log('test') });

// Checks are shell builtins that append their name to a log, so a run is cheap and visible.
function makeStopProject(commandsOf = defaultCommands, { repo = true } = {}) {
  const logFile = path.join(makeTempDir(), 'runs.log');
  const log = (name) => `echo ${name}>> "${logFile}"`;
  const root = makeProject({ repo, config: { level: 'full', commands: commandsOf(log) } });
  const env = { CLAUDE_PLUGIN_DATA: makeTempDir() };
  const stateDir = repo ? seedBaseSha(root, env) : state.resolveStateDir(root, env).dir;
  const project = {
    root, env, stateDir, log,
    runs: () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : []),
    setCommands: (commands) => fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), JSON.stringify({ level: 'full', commands })),
    edit: (text = 'edit\n', file = 'a.txt') => fs.appendFileSync(path.join(root, file), text),
    write: (file, content = 'text\n') => {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), content);
    },
    touchConfig: () => fs.appendFileSync(path.join(root, '.cimosa', 'config.json'), ' '),
    diffHash: () => state.takeDiffSnapshot(root, stateDir).snapshot.hash,
    reviewSnapshot: () => state.getReviewSnapshot(root, stateDir, []),
    seed: (verdict = 'PASS') => REVIEW_AGENT_TYPES.forEach((agentType) => state.writeVerdict(stateDir, project.reviewSnapshot().hash, agentType, { verdict })),
  };
  return project;
}

// stderr is captured: the hook writes its warnings there.
async function runStop(project, { env = project.env, input = {} } = {}) {
  const chunks = [];
  const write = process.stderr.write;
  process.stderr.write = (chunk) => { chunks.push(String(chunk)); return true; };
  try {
    const output = await stop.run({ cwd: project.root, last_assistant_message: 'done', ...input }, { cwd: project.root, env });
    return { output, stderr: chunks.join('') };
  } finally {
    process.stderr.write = write;
  }
}
const assertValidated = (result, label) => assert.deepEqual([result.output, result.stderr], [null, ''], label);

test('SC-08 GT-02 a change committed after baseSha is checked in order; three PASS verdicts validate it, advance baseSha and reset the failed-round counter', async () => {
  const p = makeStopProject();
  p.edit();
  commitAll(p.root, 'work');
  state.writeFailedRounds(p.stateDir, 2);
  const hash = p.diffHash();
  p.seed();
  assertValidated(await runStop(p));
  assert.deepEqual(p.runs(), ['lint', 'test']);
  assert.ok(state.areChecksGreen(p.stateDir, hash));
  assert.ok(state.isDiffValidated(p.stateDir, hash));
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
  assert.equal(state.readFailedRounds(p.stateDir), 0);
});

test('SC-09 EX-06 GT-18 files changed while the checks run need checks and a review of their own, also for an exempt-only diff', async () => {
  const p = makeStopProject((log) => ({ lint: `${log('lint')} && echo changed>> a.txt` }));
  p.touchConfig();
  const preHash = p.diffHash();
  p.seed();
  const blocked = await runStop(p);
  assert.equal(blocked.output.decision, 'block');
  assert.match(blocked.output.reason, NO_VERDICT);
  assert.match(blocked.output.reason, /checks change files every time/);
  assert.deepEqual(p.runs(), ['lint', 'lint']);
  const postHash = p.diffHash();
  assert.notEqual(preHash, postHash);
  assert.ok(!state.isDiffValidated(p.stateDir, preHash) && !state.isDiffValidated(p.stateDir, postHash));
});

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

test('SC-11 without baseSha the diff is taken against HEAD, with a warning, and the base is lost', () => {
  const p = makeStopProject();
  p.edit();
  commitAll(p.root, 'work');
  p.edit('more\n');
  fs.rmSync(path.join(p.stateDir, 'base-sha'));
  const taken = state.takeDiffSnapshot(p.root, p.stateDir);
  assert.equal(taken.isBaseLost, true);
  assert.match(taken.warning, /baseSha is missing/);
  assert.match(taken.snapshot.text, /\+more/);
  assert.doesNotMatch(taken.snapshot.text, /\+edit/);
});

test('SC-12 without a data directory or outside git the checks always run, with a warning', async () => {
  const p = makeStopProject();
  p.edit();
  const noData = await runStop(p, { env: {} });
  assert.equal(noData.output, null);
  assert.match(noData.stderr, /CLAUDE_PLUGIN_DATA/);
  assert.deepEqual(p.runs(), ['lint', 'test']);

  const outside = makeStopProject(defaultCommands, { repo: false });
  assert.match((await runStop(outside)).stderr, /not a git repository/);
  assert.deepEqual(outside.runs(), ['lint', 'test']);
});

test('SC-13 stop works in an unborn repository with changes', async () => {
  const unborn = makeStopProject(defaultCommands, { repo: false });
  git(unborn.root, 'init', '-q');
  unborn.write('a.txt', 'a\n');
  state.writeBaseSha(unborn.stateDir, state.EMPTY_TREE_SHA);
  unborn.seed();
  assertValidated(await runStop(unborn));
  assert.deepEqual(unborn.runs(), ['lint', 'test']);
});

test('EX-01 an exempt-only diff is validated without verdicts, and baseSha advances', async () => {
  const p = makeStopProject((log) => ({ lint: log('lint') }));
  p.touchConfig();
  const hash = p.diffHash();
  assertValidated(await runStop(p));
  assert.deepEqual(p.runs(), ['lint']);
  assert.ok(state.isDiffValidated(p.stateDir, hash));
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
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

test('GT-13 GT-14 GT-15 GT-16 a document leaves the review hash alone, committed or not, so it neither adds a review nor replaces one; every kind of code change moves it', () => {
  const p = makeStopProject();
  p.write('NOTES.md');
  assert.equal(p.reviewSnapshot().isEmpty, true, 'a document alone needs no review');
  p.edit();
  p.write('src/new file.js', 'one\n');
  const reviewed = p.reviewSnapshot().hash;
  p.write('docs/guide.md');
  assert.equal(p.reviewSnapshot().hash, reviewed, 'uncommitted document');
  commitAll(p.root, 'work');
  p.write('NOTES.md', 'more\n');
  assert.equal(p.reviewSnapshot().hash, reviewed, 'committed code and documents');

  const changes = {
    'tracked file': () => p.edit('again\n'),
    'new file': () => p.write('src/other.js'),
    'reviewed new file': () => p.write('src/new file.js', 'two\n'),
    deletion: () => fs.rmSync(path.join(p.root, 'src', 'new file.js')),
    revert: () => fs.writeFileSync(path.join(p.root, 'a.txt'), 'a\n'),
  };
  let previous = reviewed;
  for (const [name, change] of Object.entries(changes)) {
    change();
    const current = p.reviewSnapshot().hash;
    assert.notEqual(current, previous, name);
    previous = current;
  }
});

test('SG-03 a commit that differs from the checked files does not become the new starting point', () => {
  const p = makeStopProject();
  const base = state.readBaseSha(p.stateDir);
  p.edit('unchecked\n');
  commitAll(p.root, 'unchecked');
  fs.writeFileSync(path.join(p.root, 'a.txt'), 'checked\n');
  assert.equal(state.advanceBaseSha(p.root, p.stateDir), base);
  assert.equal(state.readBaseSha(p.stateDir), base);

  fs.writeFileSync(path.join(p.root, 'a.txt'), 'checked\n');
  commitAll(p.root, 'checked');
  p.write('b.txt', 'b\n');
  assert.equal(state.advanceBaseSha(p.root, p.stateDir), state.getHeadSha(p.root));
  assert.equal(state.readBaseSha(p.stateDir), state.getHeadSha(p.root));
});
