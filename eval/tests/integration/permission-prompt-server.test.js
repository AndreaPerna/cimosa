'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { handleMessage } = require('../../lib/permission-prompt-server');

const pluginDirectory = path.join(__dirname, '..', '..', '..');

function buildProject(config) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-prompt-test-'));
  execFileSync('git', ['init', '-q'], { cwd: directory });
  fs.mkdirSync(path.join(directory, '.cimosa'));
  fs.writeFileSync(path.join(directory, '.cimosa', 'config.json'), JSON.stringify(config));
  return directory;
}

const fullConfig = { level: 'full', commands: {}, testPaths: ['tests/**', '**/*.test.js'] };
const ask = (project, toolName, filePath, telemetryPath = null) => {
  const response = handleMessage(
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'approve', arguments: { tool_name: toolName, input: { file_path: filePath }, tool_use_id: 't1' } } },
    { pluginDirectory, workingDirectory: project, telemetryPath },
  );
  assert.equal(response.id, 7);
  assert.equal(response.result.content.length, 1);
  return JSON.parse(response.result.content[0].text);
};

test('an edit of a test path is approved with the input unchanged, for every write tool', () => {
  const project = buildProject(fullConfig);
  for (const toolName of ['Edit', 'Write', 'MultiEdit']) {
    assert.deepEqual(ask(project, toolName, path.join(project, 'tests', 'a.test.js')), { behavior: 'allow', updatedInput: { file_path: path.join(project, 'tests', 'a.test.js') } }, toolName);
  }
  assert.equal(ask(project, 'Edit', 'src/b.test.js').behavior, 'allow');
});

test('a reviewer may read the diff files that the plugin writes for this project, and nothing else', () => {
  const project = buildProject({ ...fullConfig, level: 'lite' });
  const { getProjectKey, getProjectRoot } = require(path.join(pluginDirectory, 'hooks', 'scripts', 'lib', 'state.js'));
  const diffs = path.join(os.tmpdir(), 'data', 'state', getProjectKey(getProjectRoot(project)), 'diffs');
  const diffFile = path.join(diffs, `${'a1'.repeat(32)}.diff`);
  assert.deepEqual(ask(project, 'Read', diffFile), { behavior: 'allow', updatedInput: { file_path: diffFile } });
  assert.equal(ask(project, 'Read', diffFile.split(path.sep).join('/')).behavior, 'allow');
  const denied = [
    ['Edit', diffFile],
    ['Write', diffFile],
    ['Grep', diffFile],
    ['Read', path.join(diffs, 'notes.txt')],
    ['Read', path.join(diffs, '..', 'base-sha')],
    ['Read', path.join(os.tmpdir(), 'data', 'state', 'f'.repeat(64), 'diffs', `${'a1'.repeat(32)}.diff`)],
    ['Read', path.join(diffs, 'x', `${'a1'.repeat(32)}.diff`)],
  ];
  for (const [toolName, filePath] of denied) assert.equal(ask(project, toolName, filePath).behavior, 'deny', `${toolName} ${filePath}`);
});

test('every other prompt is denied: non-test files, manifests, plugin config, settings, plugin directory, other tools', () => {
  const project = buildProject(fullConfig);
  const denied = [
    ['Edit', 'src/index.js'],
    ['Edit', 'package.json'],
    ['Edit', 'tests/package.json'],
    ['Edit', 'tests/requirements-dev.txt'],
    ['Write', '.cimosa/config.json'],
    ['Edit', 'tests/.claude/settings.local.json'],
    ['Edit', path.join(pluginDirectory, 'hooks', 'hooks.json')],
    ['Bash', 'tests/a.test.js'],
    ['mcp__server__tool', 'tests/a.test.js'],
  ];
  for (const [toolName, filePath] of denied) assert.equal(ask(project, toolName, filePath).behavior, 'deny', `${toolName} ${filePath}`);
  const deniedWithoutPath = handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'approve', arguments: { tool_name: 'Edit', input: {} } } }, { pluginDirectory, workingDirectory: project });
  assert.equal(JSON.parse(deniedWithoutPath.result.content[0].text).behavior, 'deny');
});

test('nothing is approved when the project is not at the full level or has no test paths', () => {
  assert.equal(ask(buildProject({ level: 'lite', testPaths: ['tests/**'] }), 'Edit', 'tests/a.test.js').behavior, 'deny');
  assert.equal(ask(buildProject({ level: 'full', testPaths: [] }), 'Edit', 'tests/a.test.js').behavior, 'deny');
});

test('each answered prompt is recorded in the telemetry file', () => {
  const project = buildProject(fullConfig);
  const telemetryPath = path.join(project, 'telemetry.jsonl');
  ask(project, 'Edit', 'tests/a.test.js', telemetryPath);
  ask(project, 'Edit', 'src/a.js', telemetryPath);
  const lines = fs.readFileSync(telemetryPath, 'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(lines.map((line) => [line.hookEventName, line.decision, line.reason]), [['PermissionPrompt', 'allow', 'Edit tests/a.test.js'], ['PermissionPrompt', 'deny', 'Edit src/a.js']]);
});
