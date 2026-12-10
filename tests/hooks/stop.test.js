'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const state = require('../../hooks/scripts/lib/state');
const { runCommand } = require('../../hooks/scripts/lib/command-runner');

const scriptPath = path.join(__dirname, '..', '..', 'hooks', 'scripts', 'stop.js');
const makeTempDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-stop-'));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'ignore' });
const commitAll = (root, message) => {
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', message);
};

// Check tool: records each run in an external log, prints a marker, and can fail, touch a file or hang.
const toolsDirectory = makeTempDirectory();
const toolScript = path.join(toolsDirectory, 'tool.js');
fs.writeFileSync(toolScript, [
  "const fs = require('node:fs');",
  "const [, , logFile, name, mode, extra] = process.argv;",
  "fs.appendFileSync(logFile, name + '\\n');",
  "console.log(name.toUpperCase() + '-OUTPUT-MARKER');",
  "if (mode === 'fail') process.exit(1);",
  "if (mode === 'touch') fs.appendFileSync(extra, 'changed by check\\n');",
  "if (mode === 'hang') {",
  "  const child = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });",
  "  fs.writeFileSync(extra, String(child.pid));",
  "  setInterval(() => {}, 1000);",
  "}",
].join('\n'));

function makeProject({ level = 'full', modes = {}, withTest = true, commit = true } = {}) {
  const root = makeTempDirectory();
  const runLog = path.join(makeTempDirectory(), 'runs.log');
  const dataDir = makeTempDirectory();
  git(root, 'init', '-q');
  fs.writeFileSync(path.join(root, 'a.txt'), 'a\n');
  const command = (name, extra = '') => `node "${toolScript}" "${runLog}" ${name} ${modes[name] || 'ok'} ${extra}`.trim();
  const commands = { lint: command('lint'), typecheck: command('typecheck'), architecture: command('architecture') };
  if (withTest) commands.test = command('test', path.join(root, 'a.txt'));
  fs.mkdirSync(path.join(root, '.cimosa'));
  fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), JSON.stringify({ level, commands }));
  if (commit) commitAll(root, 'init');
  const env = { CLAUDE_PLUGIN_DATA: dataDir };
  const stateDir = state.resolveStateDir(root, env).dir;
  if (commit) state.writeBaseSha(stateDir, state.getHeadSha(root));
  return { root, runLog, dataDir, stateDir, commands, env };
}

const runs = (project) => (fs.existsSync(project.runLog) ? fs.readFileSync(project.runLog, 'utf8').split('\n').filter(Boolean) : []);
const withEvidence = (project) => `Ran ${project.commands.test}\nTEST-OUTPUT-MARKER\nall green`;
const modify = (project, text = 'edit\n') => fs.appendFileSync(path.join(project.root, 'a.txt'), text);
const currentHash = (project) => state.getDiffSnapshot(project.root, state.readBaseSha(project.stateDir)).hash;

const reviewAgentTypes = ['cimosa:anti-cheat-judge', 'cimosa:reviewer-correctness', 'cimosa:reviewer-tests'];
const seedVerdicts = (project, verdict = 'PASS') => {
  const { hash } = state.getReviewSnapshot(project.root, project.stateDir, []);
  for (const agentType of reviewAgentTypes) state.writeVerdict(project.stateDir, hash, agentType, { verdict });
};

// Stop tests that are not about the gate start with three PASS verdicts for the current diff.
function runStop(project, { message = withEvidence(project), env = {}, cwd = project.root, keepData = true, seed = true, stopHookActive = false } = {}) {
  if (seed) seedVerdicts(project);
  const fullEnv = { ...process.env, ...env };
  delete fullEnv.CLAUDE_PLUGIN_DATA;
  if (keepData) fullEnv.CLAUDE_PLUGIN_DATA = project.dataDir;
  return new Promise((resolve) => {
    const child = spawn('node', [scriptPath], { env: fullEnv, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (status) => resolve({ status, stdout, stderr, output: stdout ? JSON.parse(stdout) : null }));
    child.stdin.end(JSON.stringify({ cwd, last_assistant_message: message, stop_hook_active: stopHookActive }));
  });
}

test('stop does nothing in lite and with absent config, even with a diff', async () => {
  const lite = makeProject({ level: 'lite' });
  modify(lite);
  const absent = makeProject();
  fs.rmSync(path.join(absent.root, '.cimosa'), { recursive: true });
  modify(absent);
  for (const project of [lite, absent]) {
    const result = await runStop(project);
    assert.deepEqual([result.status, result.stdout, result.stderr], [0, '', '']);
    assert.deepEqual(runs(project), []);
  }
});

test('stop skips an empty diff and runs nothing', async () => {
  const project = makeProject();
  const result = await runStop(project);
  assert.deepEqual([result.stdout, result.stderr], ['', '']);
  assert.deepEqual(runs(project), []);
});

test('stop runs lint, typecheck, architecture, test in order and validates on green with evidence', async () => {
  const project = makeProject();
  modify(project);
  const hash = currentHash(project);
  const result = await runStop(project);
  assert.deepEqual([result.stdout, result.stderr], ['', '']);
  assert.deepEqual(runs(project), ['lint', 'typecheck', 'architecture', 'test']);
  assert.ok(state.areChecksGreen(project.stateDir, hash));
  assert.ok(state.isDiffValidated(project.stateDir, hash));
  assert.equal(state.readBaseSha(project.stateDir), state.getHeadSha(project.root));
});

test('stop skips an already validated diff on the next run', async () => {
  const project = makeProject();
  modify(project);
  await runStop(project);
  const result = await runStop(project);
  assert.equal(result.stdout, '');
  assert.equal(runs(project).length, 4);
});

test('stop skips a diff equal to escapedHash', async () => {
  const project = makeProject();
  modify(project);
  fs.writeFileSync(path.join(project.stateDir, 'escaped-hash'), currentHash(project));
  const result = await runStop(project);
  assert.equal(result.stdout, '');
  assert.deepEqual(runs(project), []);
});

for (const failing of ['lint', 'typecheck', 'architecture', 'test']) {
  test(`stop blocks with the output tail when ${failing} fails and runs nothing after it`, async () => {
    const project = makeProject({ modes: { [failing]: 'fail' } });
    modify(project);
    const result = await runStop(project);
    assert.equal(result.output.decision, 'block');
    assert.match(result.output.reason, new RegExp(`${failing} command failed`));
    assert.match(result.output.reason, new RegExp(`${failing.toUpperCase()}-OUTPUT-MARKER`));
    const order = ['lint', 'typecheck', 'architecture', 'test'];
    assert.deepEqual(runs(project), order.slice(0, order.indexOf(failing) + 1));
    assert.equal(state.isDiffValidated(project.stateDir, currentHash(project)), false);
  });
}

test('stop checks evidence only after the commands pass, with the hook command and output tail in the reason', async () => {
  const failing = makeProject({ modes: { lint: 'fail' } });
  modify(failing);
  const failingResult = await runStop(failing, { message: 'done' });
  assert.match(failingResult.output.reason, /lint command failed/);
  assert.doesNotMatch(failingResult.output.reason, /final message/);

  const project = makeProject();
  modify(project);
  for (const message of ['done', `ran ${project.commands.test}`, `${project.commands.test}\n\`\`\``, null]) {
    const result = await runStop(project, { message });
    assert.equal(result.output.decision, 'block');
    assert.ok(result.output.reason.includes(project.commands.test));
    assert.match(result.output.reason, /TEST-OUTPUT-MARKER/);
    assert.equal(state.isDiffValidated(project.stateDir, currentHash(project)), false);
  }
});

test('stop needs no evidence when no test command is configured', async () => {
  const project = makeProject({ withTest: false });
  modify(project);
  const result = await runStop(project, { message: 'done' });
  assert.equal(result.stdout, '');
  assert.deepEqual(runs(project), ['lint', 'typecheck', 'architecture']);
});

test('stop blocks on a change committed after baseSha was initialized and then advances baseSha', async () => {
  const project = makeProject();
  modify(project);
  commitAll(project.root, 'work');
  const result = await runStop(project);
  assert.equal(result.stdout, '');
  assert.deepEqual(runs(project), ['lint', 'typecheck', 'architecture', 'test']);
  assert.equal(state.readBaseSha(project.stateDir), state.getHeadSha(project.root));
  const second = await runStop(project);
  assert.equal(second.stdout, '');
  assert.equal(runs(project).length, 4);
});

test('stop does not rerun commands or evidence when the checks are cached green for the hash', async () => {
  const project = makeProject({ modes: { lint: 'fail' } });
  modify(project);
  state.markChecksGreen(project.stateDir, currentHash(project));
  const result = await runStop(project, { message: 'no evidence at all' });
  assert.equal(result.stdout, '');
  assert.deepEqual(runs(project), []);
});

test('files changed while the checks run need checks and a review of their own', async () => {
  const project = makeProject({ modes: { test: 'touch' } });
  modify(project);
  const preHash = currentHash(project);
  const result = await runStop(project);
  assert.equal(result.output.decision, 'block');
  assert.match(result.output.reason, /No verdict for the current diff/);
  assert.match(result.output.reason, /checks change files every time/);
  assert.equal(runs(project).length, 8);
  const postHash = currentHash(project);
  assert.notEqual(preHash, postHash);
  assert.ok(!state.isDiffValidated(project.stateDir, preHash) && !state.isDiffValidated(project.stateDir, postHash));

  assert.equal((await runStop(project)).stdout, '');
  assert.equal(runs(project).length, 8);
  assert.ok(state.isDiffValidated(project.stateDir, postHash));
});

test('stop with an unreachable baseSha treats the diff as non-empty, warns, and realigns baseSha on success', async () => {
  const project = makeProject();
  state.writeBaseSha(project.stateDir, 'f'.repeat(40));
  const result = await runStop(project);
  assert.equal(result.output.decision, undefined);
  assert.match(result.output.systemMessage, /starting point[\s\S]*NOT reviewed/);
  assert.match(result.stderr, /unreachable/);
  assert.equal(runs(project).length, 4);
  assert.equal(state.readBaseSha(project.stateDir), state.getHeadSha(project.root));
  const blocked = makeProject({ modes: { lint: 'fail' } });
  state.writeBaseSha(blocked.stateDir, 'f'.repeat(40));
  const blockedResult = await runStop(blocked);
  assert.match(blockedResult.output.reason, /lint command failed[\s\S]*Warning: baseSha .* unreachable/);
});

test('stop without baseSha diffs against HEAD with a warning', async () => {
  const project = makeProject();
  fs.rmSync(path.join(project.stateDir, 'base-sha'));
  modify(project);
  const result = await runStop(project);
  assert.match(result.output.systemMessage, /starting point[\s\S]*NOT reviewed/);
  assert.match(result.stderr, /baseSha is missing/);
  assert.equal(runs(project).length, 4);
  assert.equal(state.readBaseSha(project.stateDir), state.getHeadSha(project.root));

  const committed = makeProject();
  fs.rmSync(path.join(committed.stateDir, 'base-sha'));
  modify(committed);
  commitAll(committed.root, 'work');
  assert.match((await runStop(committed)).output.systemMessage, /NOT reviewed/);
  assert.equal(runs(committed).length, 4);
});

test('stop always runs the checks, with a warning, without CLAUDE_PLUGIN_DATA or outside git', async () => {
  const project = makeProject();
  modify(project);
  const noData = await runStop(project, { keepData: false });
  assert.equal(noData.stdout, '');
  assert.match(noData.stderr, /CLAUDE_PLUGIN_DATA/);
  await runStop(project, { keepData: false });
  assert.equal(runs(project).length, 8);

  const outside = makeProject({ commit: false });
  fs.rmSync(path.join(outside.root, '.git'), { recursive: true, force: true });
  const outsideResult = await runStop(outside);
  assert.match(outsideResult.stderr, /not a git repository/);
  assert.equal(runs(outside).length, 4);
});

test('stop runs against an unborn repository with changes', async () => {
  const project = makeProject({ commit: false });
  state.writeBaseSha(project.stateDir, state.EMPTY_TREE_SHA);
  const result = await runStop(project);
  assert.equal(result.stdout, '');
  assert.equal(runs(project).length, 4);
});

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test('runCommand times out at the deadline and kills the whole process tree', async () => {
  const directory = makeTempDirectory();
  const pidFile = path.join(directory, 'grandchild.pid');
  const command = `node "${toolScript}" "${path.join(directory, 'runs.log')}" lint hang "${pidFile}"`;
  const startedAt = Date.now();
  const result = await runCommand(command, { cwd: directory, deadlineAt: startedAt + 2500 });
  assert.deepEqual([result.status, result.timedOut], [null, true]);
  assert.ok(Date.now() - startedAt < 20000);
  const grandchildPid = Number(fs.readFileSync(pidFile, 'utf8'));
  for (let attempt = 0; attempt < 20 && isProcessAlive(grandchildPid); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(isProcessAlive(grandchildPid), false);
});

test('runCommand reports success, failure and an already expired deadline', async () => {
  const deadlineAt = Date.now() + 30000;
  const ok = await runCommand('node -e "console.log(1)"', { cwd: os.tmpdir(), deadlineAt });
  assert.deepEqual([ok.status, ok.timedOut, ok.output.trim()], [0, false, '1']);
  const failed = await runCommand('node -e "process.exit(3)"', { cwd: os.tmpdir(), deadlineAt });
  assert.equal(failed.status, 3);
  const expired = await runCommand('node -e "1"', { cwd: os.tmpdir(), deadlineAt: Date.now() - 1 });
  assert.equal(expired.timedOut, true);
});

test('runCommand without a deadline waits for the command and does not report a timeout', async () => {
  const result = await runCommand('node -e "setTimeout(() => console.log(1), 300)"', { cwd: os.tmpdir() });
  assert.deepEqual([result.status, result.timedOut, result.output.trim()], [0, false, '1']);
});

// Release after a repeated block with no progress.
const retry = { stopHookActive: true };
const writeConfig = (project, commands) => fs.writeFileSync(path.join(project.root, '.cimosa', 'config.json'), JSON.stringify({ level: 'full', commands }));
const seedMixedVerdicts = (project, failingAgentTypes) => {
  const { hash } = state.getReviewSnapshot(project.root, project.stateDir, []);
  for (const agentType of reviewAgentTypes) state.writeVerdict(project.stateDir, hash, agentType, { verdict: failingAgentTypes.includes(agentType) ? 'FAIL' : 'PASS' });
};

test('stop releases with a not-validated warning when the same command fails twice on the same diff', async () => {
  const project = makeProject({ modes: { test: 'fail' } });
  modify(project);
  const baseShaBefore = state.readBaseSha(project.stateDir);
  const first = await runStop(project, retry);
  assert.equal(first.output.decision, 'block');
  const second = await runStop(project, retry);
  assert.equal(second.output.decision, undefined);
  assert.match(second.output.systemMessage, /NOT validated/);
  assert.match(second.output.systemMessage, /test command failed/);
  assert.match(second.output.systemMessage, /tool\.js/);
  assert.equal(state.isDiffValidated(project.stateDir, currentHash(project)), false);
  assert.equal(state.areChecksGreen(project.stateDir, currentHash(project)), false);
  assert.equal(state.readBaseSha(project.stateDir), baseShaBefore);
  const afterNewPrompt = await runStop(project);
  assert.equal(afterNewPrompt.output.decision, 'block');
});

test('stop always blocks the first failure, even when a stop hook is already active', async () => {
  const project = makeProject({ modes: { test: 'fail' } });
  modify(project);
  assert.equal((await runStop(project, retry)).output.decision, 'block');
});

test('stop releases when the same reviewers fail twice on the same diff, and blocks again after a new prompt', async () => {
  const project = makeProject();
  modify(project);
  seedMixedVerdicts(project, ['cimosa:reviewer-tests']);
  const first = await runStop(project, { ...retry, seed: false });
  assert.match(first.output.reason, /review round failed/);
  const second = await runStop(project, { ...retry, seed: false });
  assert.equal(second.output.decision, undefined);
  assert.match(second.output.systemMessage, /NOT validated/);
  assert.match(second.output.systemMessage, /cimosa:reviewer-tests/);
  assert.equal(state.isDiffValidated(project.stateDir, currentHash(project)), false);
  assert.equal(state.readEscapedHash(project.stateDir), null);
  const afterNewPrompt = await runStop(project, { seed: false });
  assert.equal(afterNewPrompt.output.decision, 'block');
});

test('stop blocks again when the diff changed between two failures of the same command', async () => {
  const project = makeProject({ modes: { test: 'fail' } });
  modify(project);
  await runStop(project, retry);
  modify(project, 'more\n');
  assert.equal((await runStop(project, retry)).output.decision, 'block');
});

test('stop blocks again when a different command fails on the same diff', async () => {
  const project = makeProject({ modes: { lint: 'fail' } });
  modify(project);
  await runStop(project, retry);
  writeConfig(project, { ...project.commands, lint: project.commands.lint.replace(' fail', ' ok'), typecheck: project.commands.typecheck.replace(' ok', ' fail') });
  const second = await runStop(project, retry);
  assert.equal(second.output.decision, 'block');
  assert.match(second.output.reason, /typecheck command failed/);
});

test('stop blocks again when a different set of reviewers fails on the same diff', async () => {
  const project = makeProject();
  modify(project);
  seedMixedVerdicts(project, ['cimosa:reviewer-tests']);
  await runStop(project, { ...retry, seed: false });
  seedMixedVerdicts(project, ['cimosa:reviewer-tests', 'cimosa:reviewer-correctness']);
  assert.equal((await runStop(project, { ...retry, seed: false })).output.decision, 'block');
});

test('stop releases when the same verdicts are missing twice on the same diff, and blocks again after a new prompt', async () => {
  const project = makeProject();
  modify(project);
  const baseShaBefore = state.readBaseSha(project.stateDir);
  const first = await runStop(project, { ...retry, seed: false });
  assert.match(first.output.reason, /^No verdict/);
  const second = await runStop(project, { ...retry, seed: false });
  assert.equal(second.output.decision, undefined);
  assert.match(second.output.systemMessage, /NOT validated[\s\S]*No verdict/);
  assert.equal(state.isDiffValidated(project.stateDir, currentHash(project)), false);
  assert.equal(state.readBaseSha(project.stateDir), baseShaBefore);
  assert.match((await runStop(project, { seed: false })).output.reason, /^No verdict/);
});

test('stop blocks again when the diff or the set of missing verdicts changed', async () => {
  const project = makeProject();
  modify(project);
  await runStop(project, { ...retry, seed: false });
  modify(project, 'more\n');
  assert.match((await runStop(project, { ...retry, seed: false })).output.reason, /^No verdict/);
  const { hash } = state.getReviewSnapshot(project.root, project.stateDir, []);
  state.writeVerdict(project.stateDir, hash, reviewAgentTypes[0], { verdict: 'PASS' });
  assert.match((await runStop(project, { ...retry, seed: false })).output.reason, /^No verdict/);
});

test('stop keeps blocking repeated mustReport stops', async () => {
  const mustReport = makeProject();
  modify(mustReport);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await runStop(mustReport, { ...retry, message: 'done' });
    assert.match(result.output.reason, /must report/);
  }
});

test('stop blocks when the stored previous block is corrupt', async () => {
  const project = makeProject({ modes: { test: 'fail' } });
  modify(project);
  await runStop(project, retry);
  const [recordName] = fs.readdirSync(project.stateDir).filter((name) => name.endsWith('stop-block.json'));
  assert.ok(recordName, 'the previous block must be stored in the state directory');
  fs.writeFileSync(path.join(project.stateDir, recordName), '{not json');
  assert.equal((await runStop(project, retry)).output.decision, 'block');
});

// Review exemption for harmless config.
const unreviewed = { seed: false };
const writeProjectFile = (project, file, content = 'changed') => {
  const absolute = path.join(project.root, file);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content);
};
const touchConfig = (project) => fs.appendFileSync(path.join(project.root, '.cimosa', 'config.json'), ' ');

test('stop validates an exempt-only diff without verdicts: tracked, untracked, committed and deleted', async () => {
  const changes = {
    tracked: touchConfig,
    untracked: (project) => ['.vscode/extensions.json', '.editorconfig', '.prettierignore', 'città x/.editorconfig'].forEach((file) => writeProjectFile(project, file)),
    committed: (project) => { touchConfig(project); commitAll(project.root, 'config'); },
    deleted: (project) => {
      writeProjectFile(project, 'sub dir/.prettierignore');
      commitAll(project.root, 'add');
      state.writeBaseSha(project.stateDir, state.getHeadSha(project.root));
      fs.rmSync(path.join(project.root, 'sub dir/.prettierignore'));
    },
  };
  for (const [name, change] of Object.entries(changes)) {
    const project = makeProject();
    change(project);
    const hash = currentHash(project);
    const result = await runStop(project, unreviewed);
    assert.deepEqual([result.stdout, result.stderr], ['', ''], name);
    assert.deepEqual(runs(project), ['lint', 'typecheck', 'architecture', 'test'], name);
    assert.ok(state.isDiffValidated(project.stateDir, hash), name);
    assert.equal(state.readBaseSha(project.stateDir), state.getHeadSha(project.root), name);
  }
});

test('stop still blocks an exempt-only diff on a failing check or missing test evidence', async () => {
  const failing = makeProject({ modes: { lint: 'fail' } });
  touchConfig(failing);
  assert.match((await runStop(failing, unreviewed)).output.reason, /lint command failed/);
  const silent = makeProject();
  touchConfig(silent);
  assert.match((await runStop(silent, { ...unreviewed, message: 'done' })).output.reason, /must report the test command.*copy them from the needle report/);
});

test('stop requires verdicts when any changed path is not exempt', async () => {
  const files = [
    'src/index.js', '.gitignore', '.gitattributes', 'package.json', '.mcp.json', '.claude/settings.json', '.vscode/settings.json', '.vscode/tasks.json', '.prettierrc', '.prettierrc.json',
    'sub/.cimosa/config.json', 'sub/.vscode/extensions.json', '.editorconfig.js', '.editorconfig/run.js', '.env',
  ];
  for (const file of files) {
    const project = makeProject();
    touchConfig(project);
    writeProjectFile(project, file, '');
    const result = await runStop(project, unreviewed);
    assert.match(result.output?.reason || '', /^No verdict for the current diff/, file);
  }
});

test('stop requires verdicts when a tracked sensitive file changes next to an exempt one', async () => {
  const project = makeProject();
  writeProjectFile(project, 'server.key', 'a');
  commitAll(project.root, 'key');
  state.writeBaseSha(project.stateDir, state.getHeadSha(project.root));
  writeProjectFile(project, 'server.key', 'b');
  touchConfig(project);
  assert.match((await runStop(project, unreviewed)).output?.reason || '', /^No verdict/);
});

test('stop requires verdicts for a source file renamed to an exempt name', async () => {
  const project = makeProject();
  git(project.root, 'mv', 'a.txt', '.editorconfig');
  assert.match((await runStop(project, unreviewed)).output?.reason || '', /^No verdict/);
  commitAll(project.root, 'rename');
  assert.match((await runStop(project, unreviewed)).output?.reason || '', /^No verdict/);
});

test('stop requires verdicts when the checks of an exempt-only diff change a source file', async () => {
  const project = makeProject({ modes: { test: 'touch' } });
  touchConfig(project);
  assert.match((await runStop(project, unreviewed)).output?.reason || '', /^No verdict/);
});

test('stop requires verdicts for an exempt-only diff when baseSha is unreachable', async () => {
  const project = makeProject();
  touchConfig(project);
  state.writeBaseSha(project.stateDir, 'f'.repeat(40));
  assert.match((await runStop(project, unreviewed)).output?.reason || '', /^No verdict/);
});

test('the review snapshot is never empty when git cannot list the changes', () => {
  const project = makeProject();
  touchConfig(project);
  assert.equal(state.getReviewSnapshot(project.root, project.stateDir, []).isEmpty, true);
  state.writeBaseSha(project.stateDir, 'f'.repeat(40));
  assert.equal(state.getReviewSnapshot(project.root, project.stateDir, []).isEmpty, false);
  assert.equal(state.getReviewSnapshot(makeTempDirectory(), project.stateDir, []).isEmpty, false);
});

test('changes that the diff text cannot show are never taken as already validated', async () => {
  const changes = {
    'binary content': (root, step) => fs.writeFileSync(path.join(root, 'image.bin'), Buffer.from([0xff, step, 0xfe, 0x80 + step])),
    'sensitive file': (root, step) => fs.writeFileSync(path.join(root, '.env'), `VALUE=${step}`),
  };
  for (const [label, change] of Object.entries(changes)) {
    const project = makeProject();
    change(project.root, 1);
    assert.equal((await runStop(project)).stdout, '', label);
    assert.equal(runs(project).length, 4, label);
    change(project.root, 2);
    assert.equal((await runStop(project, { seed: false })).output?.decision, 'block', label);
    assert.equal(runs(project).length, 8, label);
  }
});

test('a diff that git cannot compute blocks, then releases as not validated', async () => {
  const project = makeProject();
  modify(project);
  git(project.root, 'config', 'diff.algorithm', 'bogus');
  const first = await runStop(project, { seed: false });
  assert.equal(first.output.decision, 'block');
  assert.match(first.output.reason, /git cannot compute the changes/);
  const second = await runStop(project, { seed: false, stopHookActive: true });
  assert.match(second.output.systemMessage, /NOT validated/);
  git(project.root, 'config', '--unset', 'diff.algorithm');
  assert.equal(state.isDiffValidated(project.stateDir, currentHash(project)), false);
  assert.equal((await runStop(project, { seed: false })).output.decision, 'block');
});

test('a commit that differs from the checked files does not become the new starting point', async () => {
  const project = makeProject();
  const base = state.readBaseSha(project.stateDir);
  modify(project, 'unchecked\n');
  commitAll(project.root, 'unchecked');
  fs.writeFileSync(path.join(project.root, 'a.txt'), 'checked\n');
  assert.equal((await runStop(project)).stdout, '');
  assert.equal(state.readBaseSha(project.stateDir), base);
  assert.equal((await runStop(project, { seed: false })).stdout, '');
  assert.equal(runs(project).length, 4);

  git(project.root, 'checkout', '--', 'a.txt');
  assert.equal((await runStop(project, { seed: false })).output?.decision, 'block');
  assert.equal(runs(project).length, 8);

  fs.writeFileSync(path.join(project.root, 'a.txt'), 'checked\n');
  commitAll(project.root, 'checked');
  fs.writeFileSync(path.join(project.root, 'b.txt'), 'b\n');
  assert.equal((await runStop(project)).stdout, '');
  assert.equal(state.readBaseSha(project.stateDir), state.getHeadSha(project.root));
});
