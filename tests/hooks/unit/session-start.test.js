'use strict';
// The SessionStart context in process. The working directory is a folder that does not exist, so no git runs: git does not matter for the text.
// The base sha and the git warnings, which need a real repository, are in integration/session-start.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { run } = require('../../../hooks/scripts/session-start');
const { makeTempDirectory, makeProject } = require('./fixtures');

function writeJson(directory, relativePath, content) {
  const file = path.join(directory, relativePath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(content));
}

// A project with the given config, its settings in the home directory and the project, and the context that the hook gives for it.
function startSession(config, { source = 'startup', home = makeTempDirectory(), projectFiles } = {}) {
  const root = makeProject(config, projectFiles);
  const output = run({ source }, { cwd: path.join(root, 'no-such-directory'), env: { HOME: home, USERPROFILE: home }, projectRoot: root });
  return { output, context: output.hookSpecificOutput.additionalContext, root, home };
}

const RECOMMENDED = ['ponytail', 'context7', 'playwright', 'modern-web-guidance'];
const listRecommended = (context) => RECOMMENDED.filter((name) => new RegExp(`^- ${name} `, 'm').test(context));

test('SS-01 emits SessionStart context with the level, under 2000 characters', () => {
  const { output, context } = startSession(undefined);
  assert.equal(output.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(context, /level: lite/);
  assert.ok(context.length < 2000);
});

test('SS-02 names the skills that Claude picks on its own, even if their descriptions are not listed', () => {
  const { context } = startSession(undefined);
  for (const name of ['plan-workflow', 'test-first', 'property-testing', 'e2e-playwright']) assert.ok(context.includes(`cimosa:${name}`), name);
  assert.match(context, /you coordinate.*cimosa:needle.*Explore, model sonnet.*new foreground needle.*never SendMessage.*you commit with git add.*copied from the report of the needle/);
});

test('SS-03 reports the configured level and keeps the context bounded with many warnings', () => {
  const { context } = startSession({ level: 'full', commands: {}, testPaths: 'x' });
  assert.match(context, /level: full/);
  assert.match(context, /commands\.test is missing/);
  assert.ok(context.length < 2000);
});

test('SS-04 an invalid level falls back to lite with a warning', () => {
  const { context } = startSession({ level: 'strict' });
  assert.match(context, /level: lite/);
  assert.match(context, /"strict" is invalid/);
});

test('SS-05 names the pyramid shape and its default level when the key is absent', () => {
  assert.match(startSession(undefined).context, /^tests: pyramid, unit$/m);
});

test('SS-06 names the diamond shape and its default level', () => {
  const { context } = startSession({ testShape: 'diamond' });
  assert.match(context, /^tests: diamond, integration$/m);
  assert.doesNotMatch(context, /pyramid/);
});

test('SS-07 worst case keeps the shape line and the testShape warning within the cap', () => {
  const commands = Object.fromEntries(['format', 'lint', 'typecheck', 'test', 'architecture'].map((name) => [name, 'x']));
  const { context } = startSession({ level: 'lite', commands, testPaths: ['tests'], testShape: 'cube' });
  assert.match(context, /^tests: pyramid, unit$/m);
  assert.match(context, /Warning: .*testShape.*"cube"/);
  assert.deepEqual(listRecommended(context), RECOMMENDED);
  assert.ok(context.length <= 1900, String(context.length));
});

test('SS-08 recommends the companion plugins that are missing, with the commands to install them', () => {
  const { context } = startSession(undefined);
  assert.deepEqual(listRecommended(context), RECOMMENDED);
  for (const command of ['claude plugin marketplace add DietrichGebert/ponytail', 'claude plugin install ponytail@ponytail', 'claude plugin install context7@claude-plugins-official', 'claude plugin install playwright@claude-plugins-official', 'claude plugin marketplace add GoogleChrome/modern-web-guidance', 'claude plugin install modern-web-guidance@googlechrome']) {
    assert.ok(context.includes(command), command);
  }
  assert.ok(context.length < 1900);
});

// Plugins enabled on the claude.ai account or loaded by the desktop app are in no settings file: only Claude sees them.
test('SS-09 the recommendation leaves out plugins already available in the session', () => {
  assert.match(startSession(undefined).context, /Skip any whose skills, tools or MCP server \(even still connecting\) you already have/);
});

for (const name of RECOMMENDED) {
  for (const [label, directory, file] of [
    ['user settings', 'home', '.claude/settings.json'],
    ['project settings', 'project', '.claude/settings.json'],
    ['project local settings', 'project', '.claude/settings.local.json'],
  ]) {
    test(`SS-10 does not recommend ${name} when its plugin is enabled in ${label}`, () => {
      const settings = { enabledPlugins: { [`${name}@any`]: true } };
      const home = makeTempDirectory();
      if (directory === 'home') writeJson(home, file, settings);
      const { context } = startSession(undefined, { home, projectFiles: directory === 'project' ? { [file]: JSON.stringify(settings) } : {} });
      assert.deepEqual(listRecommended(context), RECOMMENDED.filter((other) => other !== name));
    });
  }
}

test('SS-10 modern-web-guidance@googlechrome installed and enabled is not recommended', () => {
  const { context } = startSession(undefined, { projectFiles: { '.claude/settings.json': JSON.stringify({ enabledPlugins: { 'modern-web-guidance@googlechrome': true } }) } });
  assert.ok(!listRecommended(context).includes('modern-web-guidance'));
  assert.ok(!context.includes('claude plugin install modern-web-guidance@googlechrome'));
});

test('SS-11 context7 and playwright also count when configured as MCP servers', () => {
  const mcpServers = { context7: { type: 'http', url: 'https://example.test' }, playwright: { command: 'npx' } };
  const setups = {
    user: () => ({ home: (home) => writeJson(home, '.claude.json', { mcpServers }) }),
    local: () => ({ home: (home, root) => writeJson(home, '.claude.json', { projects: { [fs.realpathSync.native(root).replaceAll('\\', '/')]: { mcpServers } } }) }),
    project: () => ({ files: { '.mcp.json': JSON.stringify({ mcpServers }) } }),
  };
  for (const [label, setUp] of Object.entries(setups)) {
    const { home: writeHome, files } = setUp();
    const home = makeTempDirectory();
    const root = makeProject(undefined, files);
    writeHome?.(home, root);
    const output = run({ source: 'startup' }, { cwd: path.join(root, 'no-such-directory'), env: { HOME: home, USERPROFILE: home }, projectRoot: root });
    assert.deepEqual(listRecommended(output.hookSpecificOutput.additionalContext), ['ponytail', 'modern-web-guidance'], label);
  }
});

test('SS-12 a companion plugin disabled explicitly is still recommended', () => {
  const settings = { enabledPlugins: { 'ponytail@ponytail': false, 'context7@claude-plugins-official': false, 'modern-web-guidance@googlechrome': false } };
  const { context } = startSession(undefined, { projectFiles: { '.claude/settings.json': JSON.stringify(settings) } });
  assert.deepEqual(listRecommended(context), RECOMMENDED);
});

test('SS-13 warnings come before the recommendation', () => {
  const { context } = startSession({ level: 'strict' });
  assert.ok(context.includes('Warning') && context.includes('- ponytail '));
  assert.ok(context.indexOf('Warning') < context.indexOf('- ponytail '));
});

test('SS-14 a long warning list plus the recommendation is cut at the limit and the warnings survive', () => {
  const commands = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`bad${i}`, 'x'.repeat(40)]));
  const { context } = startSession({ level: 'strict', commands, testPaths: 'x', ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`unknown${i}`, 1])) });
  assert.equal(context.length, 1900);
  assert.match(context, /"strict" is invalid/);
});

for (const source of ['resume', 'compact', 'fork']) {
  test(`SS-15 the recommendation is not repeated when a session continues (${source})`, () => {
    assert.deepEqual(listRecommended(startSession(undefined, { source }).context), []);
  });
}
