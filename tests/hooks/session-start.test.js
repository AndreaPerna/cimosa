'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const state = require('../../hooks/scripts/lib/state');

const scriptPath = path.join(__dirname, '..', '..', 'hooks', 'scripts', 'session-start.js');
const makeTempDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-start-'));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function makeRepository({ withCommit }) {
  const root = makeTempDirectory();
  git(root, 'init', '-q');
  if (withCommit) {
    fs.writeFileSync(path.join(root, 'a.txt'), 'a');
    git(root, 'add', 'a.txt');
    git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'init');
  }
  return root;
}

function writeSettings(directory, relativePath, settings) {
  const file = path.join(directory, relativePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings));
}

// Runs the hook with an isolated home and plugin data directory.
function runSessionStart(cwd, { home = makeTempDirectory(), dataDir = makeTempDirectory(), withData = true, source = 'startup' } = {}) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.CLAUDE_PLUGIN_DATA;
  if (withData) env.CLAUDE_PLUGIN_DATA = dataDir;
  const result = spawnSync('node', [scriptPath], { input: JSON.stringify({ cwd, source }), encoding: 'utf8', env });
  assert.equal(result.status, 0);
  const output = result.stdout ? JSON.parse(result.stdout) : null;
  return { output, context: output?.hookSpecificOutput.additionalContext, dataDir, home, stderr: result.stderr };
}

test('emits SessionStart context with the level, under 2000 characters', () => {
  const root = makeRepository({ withCommit: true });
  const { output, context } = runSessionStart(root);
  assert.equal(output.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(context, /level: lite/);
  assert.ok(context.length < 2000);
});

test('names the skills that Claude picks on its own, even if their descriptions are not listed', () => {
  const { context } = runSessionStart(makeRepository({ withCommit: true }));
  for (const name of ['plan-workflow', 'test-first', 'property-testing', 'e2e-playwright']) assert.ok(context.includes(`cimosa:${name}`), name);
  assert.match(context, /you coordinate.*cimosa:needle.*Explore, model sonnet.*new foreground needle.*never SendMessage.*you commit with git add.*copied from the report of the needle/);
});

test('reports the configured level and keeps the context bounded with many warnings', () => {
  const root = makeRepository({ withCommit: true });
  fs.mkdirSync(path.join(root, '.cimosa'));
  fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), JSON.stringify({ level: 'full', commands: {}, testPaths: 'x' }));
  const { context } = runSessionStart(root);
  assert.match(context, /level: full/);
  assert.match(context, /commands\.test is missing/);
  assert.ok(context.length < 2000);
});

test('invalid level falls back to lite with a warning', () => {
  const root = makeRepository({ withCommit: true });
  fs.mkdirSync(path.join(root, '.cimosa'));
  fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), JSON.stringify({ level: 'strict' }));
  const { context } = runSessionStart(root);
  assert.match(context, /level: lite/);
  assert.match(context, /"strict" is invalid/);
});

const RECOMMENDED = ['ponytail', 'context7', 'playwright', 'modern-web-guidance'];

function writeConfig(root, config) {
  fs.mkdirSync(path.join(root, '.cimosa'));
  fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), JSON.stringify(config));
}

test('names the pyramid shape and its default level when the key is absent', () => {
  assert.match(runSessionStart(makeRepository({ withCommit: true })).context, /^tests: pyramid, unit$/m);
});

test('names the diamond shape and its default level', () => {
  const root = makeRepository({ withCommit: true });
  writeConfig(root, { testShape: 'diamond' });
  const { context } = runSessionStart(root);
  assert.match(context, /^tests: diamond, integration$/m);
  assert.doesNotMatch(context, /pyramid/);
});

test('worst case keeps the shape line and the testShape warning within the cap', () => {
  const root = makeRepository({ withCommit: true });
  const commands = Object.fromEntries(['format', 'lint', 'typecheck', 'test', 'architecture'].map((name) => [name, 'x']));
  writeConfig(root, { level: 'lite', commands, testPaths: ['tests'], testShape: 'cube' });
  const { context } = runSessionStart(root);
  assert.match(context, /^tests: pyramid, unit$/m);
  assert.match(context, /Warning: .*testShape.*"cube"/);
  assert.deepEqual(listRecommended(context), RECOMMENDED);
  assert.ok(context.length <= 1900, String(context.length));
});
const listRecommended = (context) => RECOMMENDED.filter((name) => new RegExp(`^- ${name} `, 'm').test(context));

test('recommends the companion plugins that are missing, with the commands to install them', () => {
  const { context } = runSessionStart(makeRepository({ withCommit: true }));
  assert.deepEqual(listRecommended(context), RECOMMENDED);
  for (const command of ['claude plugin marketplace add DietrichGebert/ponytail', 'claude plugin install ponytail@ponytail', 'claude plugin install context7@claude-plugins-official', 'claude plugin install playwright@claude-plugins-official', 'claude plugin marketplace add GoogleChrome/modern-web-guidance', 'claude plugin install modern-web-guidance@googlechrome']) {
    assert.ok(context.includes(command), command);
  }
  assert.ok(context.length < 1900);
});

// Plugins enabled on the claude.ai account or loaded by the desktop app are in no settings file: only Claude sees them.
test('the recommendation leaves out plugins already available in the session', () => {
  const { context } = runSessionStart(makeRepository({ withCommit: true }));
  assert.match(context, /Skip any whose skills, tools or MCP server \(even still connecting\) you already have/);
});

for (const name of RECOMMENDED) {
  for (const [label, directory, file] of [
    ['user settings', 'home', '.claude/settings.json'],
    ['project settings', 'project', '.claude/settings.json'],
    ['project local settings', 'project', '.claude/settings.local.json'],
  ]) {
    test(`does not recommend ${name} when its plugin is enabled in ${label}`, () => {
      const root = makeRepository({ withCommit: true });
      const home = makeTempDirectory();
      writeSettings(directory === 'home' ? home : root, file, { enabledPlugins: { [`${name}@any`]: true } });
      assert.deepEqual(listRecommended(runSessionStart(root, { home }).context), RECOMMENDED.filter((other) => other !== name));
    });
  }
}

test('context7 and playwright also count when configured as MCP servers', () => {
  const mcpServers = { context7: { type: 'http', url: 'https://example.test' }, playwright: { command: 'npx' } };
  const setups = {
    user: (home) => writeSettings(home, '.claude.json', { mcpServers }),
    local: (home, root) => writeSettings(home, '.claude.json', { projects: { [fs.realpathSync.native(root).replaceAll('\\', '/')]: { mcpServers } } }),
    project: (home, root) => writeSettings(root, '.mcp.json', { mcpServers }),
  };
  for (const [label, setUp] of Object.entries(setups)) {
    const root = makeRepository({ withCommit: true });
    const home = makeTempDirectory();
    setUp(home, root);
    assert.deepEqual(listRecommended(runSessionStart(root, { home }).context), ['ponytail', 'modern-web-guidance'], label);
  }
});

test('a companion plugin disabled explicitly is still recommended', () => {
  const root = makeRepository({ withCommit: true });
  writeSettings(root, '.claude/settings.json', { enabledPlugins: { 'ponytail@ponytail': false, 'context7@claude-plugins-official': false, 'modern-web-guidance@googlechrome': false } });
  assert.deepEqual(listRecommended(runSessionStart(root).context), RECOMMENDED);
});

test('warnings come before the recommendation', () => {
  const root = makeRepository({ withCommit: true });
  fs.mkdirSync(path.join(root, '.cimosa'));
  fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), JSON.stringify({ level: 'strict' }));
  const { context } = runSessionStart(root);
  assert.ok(context.includes('Warning') && context.includes('- ponytail '));
  assert.ok(context.indexOf('Warning') < context.indexOf('- ponytail '));
});

test('a long warning list plus the recommendation is cut at the limit and the warnings survive', () => {
  const root = makeRepository({ withCommit: true });
  fs.mkdirSync(path.join(root, '.cimosa'));
  const commands = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`bad${i}`, 'x'.repeat(40)]));
  fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), JSON.stringify({ level: 'strict', commands, testPaths: 'x', ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`unknown${i}`, 1])) }));
  const { context } = runSessionStart(root);
  assert.equal(context.length, 1900);
  assert.match(context, /"strict" is invalid/);
});

test('modern-web-guidance@googlechrome installed and enabled is not recommended', () => {
  const root = makeRepository({ withCommit: true });
  writeSettings(root, '.claude/settings.json', { enabledPlugins: { 'modern-web-guidance@googlechrome': true } });
  const { context } = runSessionStart(root);
  assert.ok(!listRecommended(context).includes('modern-web-guidance'));
  assert.ok(!context.includes('claude plugin install modern-web-guidance@googlechrome'));
});

test('the recommendation is not repeated when a session continues', () => {
  for (const source of ['resume', 'compact', 'fork']) {
    assert.deepEqual(listRecommended(runSessionStart(makeRepository({ withCommit: true }), { source }).context), [], source);
  }
});

test('first start sets baseSha to HEAD and a later start keeps it', () => {
  const root = makeRepository({ withCommit: true });
  const first = runSessionStart(root);
  const stateDir = state.resolveStateDir(state.getProjectRoot(root), { CLAUDE_PLUGIN_DATA: first.dataDir }).dir;
  const initialHead = git(root, 'rev-parse', 'HEAD');
  assert.equal(state.readBaseSha(stateDir), initialHead);

  fs.writeFileSync(path.join(root, 'b.txt'), 'b');
  git(root, 'add', 'b.txt');
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'second');
  runSessionStart(root, { dataDir: first.dataDir });
  assert.equal(state.readBaseSha(stateDir), initialHead);
});

test('first start in a repository without commits sets baseSha to the empty tree', () => {
  const root = makeRepository({ withCommit: false });
  const { dataDir } = runSessionStart(root);
  const stateDir = state.resolveStateDir(state.getProjectRoot(root), { CLAUDE_PLUGIN_DATA: dataDir }).dir;
  assert.equal(state.readBaseSha(stateDir), state.EMPTY_TREE_SHA);
});

test('full level warns about missing plugin data and non-git projects, lite stays quiet', () => {
  const fullRoot = makeRepository({ withCommit: true });
  fs.mkdirSync(path.join(fullRoot, '.cimosa'));
  fs.writeFileSync(path.join(fullRoot, '.cimosa', 'config.json'), JSON.stringify({ level: 'full' }));
  assert.match(runSessionStart(fullRoot, { withData: false }).context, /CLAUDE_PLUGIN_DATA is not set/);

  const plainDirectory = makeTempDirectory();
  fs.mkdirSync(path.join(plainDirectory, '.cimosa'));
  fs.writeFileSync(path.join(plainDirectory, '.cimosa', 'config.json'), JSON.stringify({ level: 'full' }));
  assert.match(runSessionStart(plainDirectory).context, /not a git repository/);

  assert.doesNotMatch(runSessionStart(makeTempDirectory(), { withData: false }).context, /CLAUDE_PLUGIN_DATA|git repository/);
});

test('never throws on garbage input', () => {
  const result = spawnSync('node', [scriptPath], { input: 'not json', encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
});
