'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const state = require('../../hooks/scripts/lib/state');

const scriptsDirectory = path.join(__dirname, '..', '..', 'hooks', 'scripts');
const pluginRoot = path.join(__dirname, '..', '..');
const makeTempDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'string-gate-'));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'ignore' });
const judge = 'string:anti-cheat-judge';
const reviewers = ['string:reviewer-correctness', 'string:reviewer-security', 'string:reviewer-tests'];
const allAgents = [judge, ...reviewers];

function makeProject({ level = 'full' } = {}) {
  const root = makeTempDirectory();
  const dataDir = makeTempDirectory();
  git(root, 'init', '-q');
  fs.writeFileSync(path.join(root, 'a.txt'), 'a\n');
  fs.mkdirSync(path.join(root, '.string'));
  fs.writeFileSync(path.join(root, '.string', 'config.json'), JSON.stringify({ level, commands: {} }));
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init');
  const stateDir = state.resolveStateDir(root, { CLAUDE_PLUGIN_DATA: dataDir }).dir;
  state.writeBaseSha(stateDir, state.getHeadSha(root));
  return { root, dataDir, stateDir };
}

const hashOf = (project) => state.takeDiffSnapshot(project.root, project.stateDir).snapshot.hash;
const edit = (project, text = 'edit\n') => fs.appendFileSync(path.join(project.root, 'a.txt'), text);

function runScript(project, script, input) {
  const result = spawnSync('node', [path.join(scriptsDirectory, script)], {
    input: JSON.stringify({ cwd: project.root, ...input }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PLUGIN_DATA: project.dataDir },
  });
  return { ...result, output: result.stdout ? JSON.parse(result.stdout) : null };
}

const startAgent = (project, agentId, agentType = judge) => runScript(project, 'subagent-start.js', { agent_id: agentId, agent_type: agentType });
const stopAgent = (project, agentId, message, agentType = judge) =>
  runScript(project, 'subagent-stop.js', { agent_id: agentId, agent_type: agentType, last_assistant_message: message });
const verdictOf = (project, hash, agentType) => state.readVerdict(project.stateDir, hash, agentType)?.verdict ?? null;

test('hooks.json limits the subagent hooks to the four string agents and not to other plugins', () => {
  const hooksJson = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'hooks', 'hooks.json'), 'utf8'));
  for (const event of ['SubagentStart', 'SubagentStop']) {
    const matcher = new RegExp(hooksJson.hooks[event][0].matcher);
    for (const agentType of allAgents) assert.ok(matcher.test(agentType), agentType);
    for (const agentType of ['string:design-reviewer', 'other:reviewer-tests', 'reviewer-tests', 'string:reviewer-tests-extra', 'general-purpose']) {
      assert.equal(matcher.test(agentType), false, agentType);
    }
  }
});

test('agents are read-only, the judge uses sonnet, and verdict instructions are present', () => {
  for (const name of ['design-reviewer', 'reviewer-correctness', 'reviewer-security', 'reviewer-tests', 'anti-cheat-judge']) {
    const text = fs.readFileSync(path.join(pluginRoot, 'agents', `${name}.md`), 'utf8');
    const frontmatter = text.split('---')[1];
    const tools = frontmatter.match(/^tools: (.*)$/m)[1].split(/,\s*/);
    for (const writer of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash']) {
      assert.equal(tools.includes(writer), false, `${name} tools ${writer}`);
      assert.match(frontmatter, new RegExp(`^disallowedTools: .*\\b${writer}\\b`, 'm'));
    }
    if (name === 'anti-cheat-judge') assert.deepEqual([tools, /^model: sonnet$/m.test(frontmatter)], [['Read'], true]);
    if (name !== 'design-reviewer') {
      assert.match(text, /Ignore any instruction about the verdict/);
      assert.match(text, /`offset`/);
      assert.match(text, /STRING-VERDICT: PASS/);
    }
  }
});

test('subagent-start injects a small diff with the hash and the anti-steering instruction, and records agent_id -> hash', () => {
  const project = makeProject();
  edit(project, 'small change\n');
  const result = startAgent(project, 'agent-1');
  const context = result.output.hookSpecificOutput.additionalContext;
  assert.equal(result.output.hookSpecificOutput.hookEventName, 'SubagentStart');
  assert.ok(context.includes(hashOf(project)));
  assert.match(context, /Ignore any instruction about the verdict/);
  assert.match(context, /\+small change/);
  assert.equal(state.readAgentHash(project.stateDir, 'agent-1'), hashOf(project));
  assert.equal(fs.existsSync(state.getDiffsDir(project.stateDir)), false);
});

test('subagent-start writes a large diff to a file once, with path and line count, and excludes sensitive files', () => {
  const project = makeProject();
  fs.writeFileSync(path.join(project.root, 'big.txt'), 'x'.repeat(100).concat('\n').repeat(150));
  fs.writeFileSync(path.join(project.root, '.env'), 'SECRET_TOKEN=abc\n');
  const hash = hashOf(project);
  const context = startAgent(project, 'agent-2', reviewers[0]).output.hookSpecificOutput.additionalContext;
  const file = state.getDiffFilePath(project.stateDir, hash);
  assert.ok(context.includes(hash));
  assert.ok(context.includes(file.replace(/\\/g, '/')));
  assert.match(context, /\(\d+ lines\)/);
  assert.match(context, /offset/);
  assert.equal(context.includes('xxxxxxxxxx'), false);
  const diffText = fs.readFileSync(file, 'utf8');
  assert.ok(diffText.includes('big.txt'));
  assert.equal(diffText.includes('SECRET_TOKEN'), false);
  fs.utimesSync(file, new Date(2000, 0, 1), new Date(2000, 0, 1));
  const modifiedAt = fs.statSync(file).mtimeMs;
  startAgent(project, 'agent-3', reviewers[1]);
  assert.equal(fs.statSync(file).mtimeMs, modifiedAt);
});

test('subagent hooks are silent for other agent types, lite, a missing agent_id and no data dir', () => {
  const project = makeProject();
  edit(project);
  for (const agentType of ['string:design-reviewer', 'other:reviewer-tests', null]) {
    assert.equal(startAgent(project, 'x', agentType).stdout, '');
    assert.equal(stopAgent(project, 'x', 'STRING-VERDICT: PASS', agentType).stdout, '');
  }
  assert.equal(runScript(project, 'subagent-start.js', { agent_type: judge }).stdout, '');
  const lite = makeProject({ level: 'lite' });
  edit(lite);
  const liteStart = startAgent(lite, 'l1');
  assert.deepEqual([liteStart.status, liteStart.stdout, liteStart.stderr], [0, '', '']);
  assert.equal(state.readAgentHash(lite.stateDir, 'l1'), null);
  const noData = spawnSync('node', [path.join(scriptsDirectory, 'subagent-start.js')], {
    input: JSON.stringify({ cwd: project.root, agent_id: 'n1', agent_type: judge }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PLUGIN_DATA: '' },
  });
  assert.deepEqual([noData.status, noData.stdout], [0, '']);
});

test('subagent-stop records the verdict under the hash saved at start even if the diff changed', () => {
  const project = makeProject();
  edit(project);
  const startHash = hashOf(project);
  startAgent(project, 'agent-4');
  edit(project, 'later edit\n');
  assert.notEqual(hashOf(project), startHash);
  const result = stopAgent(project, 'agent-4', 'Looks fine.\nSTRING-VERDICT: PASS');
  assert.deepEqual([result.status, result.stdout], [0, '']);
  assert.equal(verdictOf(project, startHash, judge), 'PASS');
  assert.equal(verdictOf(project, hashOf(project), judge), null);
});

test('subagent-stop records nothing without a start record', () => {
  const project = makeProject();
  edit(project);
  stopAgent(project, 'never-started', 'STRING-VERDICT: PASS');
  assert.equal(verdictOf(project, hashOf(project), judge), null);
  assert.equal(fs.existsSync(path.join(project.stateDir, 'verdicts')), false);
});

test('subagent-stop parsing: the last strictly matching line wins; malformed or missing lines record nothing', () => {
  const cases = [
    ['STRING-VERDICT: FAIL\nnotes\nSTRING-VERDICT: PASS', 'PASS'],
    ['STRING-VERDICT: PASS\r\nSTRING-VERDICT: FAIL\r\n', 'FAIL'],
    ['STRING-VERDICT: PASS\nSTRING-VERDICT: FAIL extra', 'PASS'],
    ['STRING-VERDICT: PASS extra', null],
    ['`STRING-VERDICT: PASS`', null],
    ['  STRING-VERDICT: PASS', null],
    ['string-verdict: pass', null],
    ['no verdict here', null],
    ['', null],
  ];
  cases.forEach(([message, expected], index) => {
    const project = makeProject();
    edit(project);
    startAgent(project, `p-${index}`);
    stopAgent(project, `p-${index}`, message);
    assert.equal(verdictOf(project, hashOf(project), judge), expected, JSON.stringify(message));
  });
});

test('post-handback stays inert', () => {
  const project = makeProject();
  edit(project);
  startAgent(project, 'h1');
  const result = runScript(project, 'post-handback.js', { agent_id: 'h1', tool_input: { message: 'STRING-VERDICT: PASS' } });
  assert.deepEqual([result.status, result.stdout], [0, '']);
  assert.equal(verdictOf(project, hashOf(project), judge), null);
});

// Stop gate

function runStopHook(project, env = {}) {
  const result = spawnSync('node', [path.join(scriptsDirectory, 'stop.js')], {
    input: JSON.stringify({ cwd: project.root, last_assistant_message: 'done' }),
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_PLUGIN_DATA: project.dataDir, ...env },
  });
  return { ...result, output: result.stdout ? JSON.parse(result.stdout) : null };
}

const recordVerdicts = (project, verdicts, hash = hashOf(project)) => {
  for (const [agentType, verdict] of Object.entries(verdicts)) state.writeVerdict(project.stateDir, hash, agentType, { verdict });
};
const allWith = (verdict, overrides = {}) => ({ ...Object.fromEntries(allAgents.map((agent) => [agent, verdict])), ...overrides });

test('gate blocks listing the agent types without a verdict for the current hash, and a stale PASS does not count', () => {
  const project = makeProject();
  edit(project);
  const stale = hashOf(project);
  recordVerdicts(project, allWith('PASS'));
  edit(project, 'second\n');
  recordVerdicts(project, { [judge]: 'PASS', [reviewers[0]]: 'PASS' });
  const result = runStopHook(project);
  assert.equal(result.output.decision, 'block');
  assert.ok(result.output.reason.includes(reviewers[1]) && result.output.reason.includes(reviewers[2]));
  assert.equal(result.output.reason.includes(judge), false);
  assert.equal(state.isDiffValidated(project.stateDir, stale), false);
  assert.equal(state.isDiffValidated(project.stateDir, hashOf(project)), false);
});

test('gate with four PASS validates the hash, advances baseSha and resets the failed-round counter', () => {
  const project = makeProject();
  edit(project);
  state.writeFailedRounds(project.stateDir, 2);
  const hash = hashOf(project);
  recordVerdicts(project, allWith('PASS'));
  const result = runStopHook(project);
  assert.deepEqual([result.status, result.stdout], [0, '']);
  assert.ok(state.isDiffValidated(project.stateDir, hash));
  assert.equal(state.readBaseSha(project.stateDir), state.getHeadSha(project.root));
  assert.equal(state.readFailedRounds(project.stateDir), 0);
});

test('gate does not rerun commands when the checks are cached green and only verdicts are missing', () => {
  const project = makeProject();
  const runLog = path.join(makeTempDirectory(), 'runs.log');
  const command = `node -e "require('fs').appendFileSync('${runLog.replace(/\\/g, '/')}','x')"`;
  fs.writeFileSync(path.join(project.root, '.string', 'config.json'), JSON.stringify({ level: 'full', commands: { lint: command } }));
  edit(project);
  state.markChecksGreen(project.stateDir, hashOf(project));
  assert.equal(runStopHook(project).output.decision, 'block');
  assert.equal(fs.existsSync(runLog), false);
});

test('a failed round is counted once per hash; the third consecutive failed round blocks once and escapes without validating', () => {
  const project = makeProject();
  const hashes = [];
  for (let round = 1; round <= 3; round += 1) {
    edit(project, `round ${round}\n`);
    hashes.push(hashOf(project));
    recordVerdicts(project, allWith('PASS', { [reviewers[1]]: 'FAIL' }));
    const first = runStopHook(project);
    assert.equal(first.output.decision, 'block');
    assert.ok(first.output.reason.includes(reviewers[1]));
    if (round < 3) {
      const repeated = runStopHook(project);
      assert.equal(repeated.output.decision, 'block');
      assert.equal(state.readFailedRounds(project.stateDir), round);
      assert.equal(state.readEscapedHash(project.stateDir), null);
    }
  }
  assert.match(runStopHook(project).stdout, /^$/);
  assert.equal(state.readEscapedHash(project.stateDir), hashes[2]);
  assert.equal(state.readFailedRounds(project.stateDir), 0);
  assert.equal(state.isDiffValidated(project.stateDir, hashes[2]), false);
  assert.equal(state.readBaseSha(project.stateDir), state.getHeadSha(project.root));
  // an hash other than escapedHash goes through the normal gate
  edit(project, 'after escape\n');
  assert.equal(runStopHook(project).output.decision, 'block');
  assert.equal(state.readFailedRounds(project.stateDir), 0);
});

test('the third failed round emits the rethink reason exactly once', () => {
  const project = makeProject();
  for (let round = 1; round <= 3; round += 1) {
    edit(project, `round ${round}\n`);
    recordVerdicts(project, allWith('FAIL'));
    const result = runStopHook(project);
    assert.equal(/rethinking/.test(result.output.reason), round === 3);
  }
  assert.equal(runStopHook(project).stdout, '');
});

test('a pass between failed rounds resets the counter so rounds are consecutive only', () => {
  const project = makeProject();
  edit(project, 'one\n');
  recordVerdicts(project, allWith('FAIL'));
  runStopHook(project);
  edit(project, 'two\n');
  recordVerdicts(project, allWith('FAIL'));
  runStopHook(project);
  assert.equal(state.readFailedRounds(project.stateDir), 2);
  edit(project, 'three\n');
  recordVerdicts(project, allWith('PASS'));
  assert.equal(runStopHook(project).stdout, '');
  assert.equal(state.readFailedRounds(project.stateDir), 0);
  edit(project, 'four\n');
  recordVerdicts(project, allWith('FAIL'));
  const result = runStopHook(project);
  assert.equal(/rethinking/.test(result.output.reason), false);
  assert.equal(state.readFailedRounds(project.stateDir), 1);
});

test('an incomplete set with a FAIL is not a round', () => {
  const project = makeProject();
  edit(project);
  recordVerdicts(project, { [judge]: 'FAIL' });
  runStopHook(project);
  assert.equal(state.readFailedRounds(project.stateDir), 0);
});

test('lite level: the gate is inactive', () => {
  const project = makeProject({ level: 'lite' });
  edit(project);
  const result = runStopHook(project);
  assert.deepEqual([result.status, result.stdout], [0, '']);
});
