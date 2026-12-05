'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const state = require('../../hooks/scripts/lib/state');

const scriptPath = path.join(__dirname, '..', '..', 'hooks', 'scripts', 'pre-file.js');
const makeTempDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'string-file-'));

function makeProject(config) {
  const root = makeTempDirectory();
  if (config !== undefined) {
    fs.mkdirSync(path.join(root, '.string'));
    fs.writeFileSync(path.join(root, '.string', 'config.json'), typeof config === 'string' ? config : JSON.stringify(config));
  }
  return root;
}

const pluginRoot = makeTempDirectory();
const dataDir = makeTempDirectory();

function runFileHook(toolName, toolInput, { cwd, agentType, withData = true } = {}) {
  const env = { ...process.env, CLAUDE_PLUGIN_ROOT: pluginRoot };
  delete env.CLAUDE_PLUGIN_DATA;
  if (withData) env.CLAUDE_PLUGIN_DATA = dataDir;
  const payload = { cwd, tool_name: toolName, tool_input: toolInput };
  if (agentType) payload.agent_type = agentType;
  const result = spawnSync('node', [scriptPath], { input: JSON.stringify(payload), encoding: 'utf8', env });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput : null;
}

const projects = {
  absent: makeProject(),
  invalid: makeProject('{ not json'),
  lite: makeProject({ level: 'lite' }),
  full: makeProject({ level: 'full' }),
};

const sensitiveFiles = ['.env', 'sub/.env.local', 'cert.pem', 'keys/server.key', 'id_rsa', 'id_rsa.pub', 'credentials.json', '.git/config', '.git/hooks/pre-commit'];
const ordinaryFiles = ['.env.example', '.env.sample', 'src/index.js', 'README.md', '.gitignore', '.github/workflows/ci.yml', 'package.json', 'src/key.js'];

function toolInputsFor(toolName, file) {
  if (toolName === 'NotebookEdit') return { notebook_path: file };
  if (toolName === 'Grep') return { pattern: 'anything', path: file };
  if (toolName === 'Glob') return { pattern: '**/*', path: file };
  return { file_path: file };
}

for (const [label, root] of Object.entries(projects)) {
  test(`pre-file denies sensitive files for every tool (config ${label})`, () => {
    for (const toolName of ['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Grep', 'Glob']) {
      for (const file of sensitiveFiles) {
        const output = runFileHook(toolName, toolInputsFor(toolName, path.join(root, file)), { cwd: root });
        assert.equal(output?.permissionDecision, 'deny', `${toolName} ${file}`);
        assert.equal(output.hookEventName, 'PreToolUse');
      }
    }
  });

  test(`pre-file stays silent on ordinary reads and searches (config ${label})`, () => {
    for (const toolName of ['Read', 'Grep', 'Glob']) {
      for (const file of ordinaryFiles) {
        assert.equal(runFileHook(toolName, toolInputsFor(toolName, path.join(root, file)), { cwd: root }), null, `${toolName} ${file}`);
      }
    }
    assert.equal(runFileHook('Grep', { pattern: 'api\\.key|\\.pem|id_rsa' }, { cwd: root }), null);
    assert.equal(runFileHook('Glob', { pattern: '**/*.js' }, { cwd: root }), null);
    assert.equal(runFileHook('Read', { file_path: 'src/index.js' }, { cwd: root }), null);
  });
}

test('pre-file denies Glob patterns and Grep globs that target sensitive files', () => {
  const cwd = projects.lite;
  assert.equal(runFileHook('Glob', { pattern: '**/*.pem' }, { cwd })?.permissionDecision, 'deny');
  assert.equal(runFileHook('Glob', { pattern: '**/.env' }, { cwd })?.permissionDecision, 'deny');
  assert.equal(runFileHook('Grep', { pattern: 'x', glob: '*.key' }, { cwd })?.permissionDecision, 'deny');
});

test('pre-file asks on config changes in full only, and never on reads', () => {
  const configFile = path.join(projects.full, '.string', 'config.json');
  for (const toolName of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
    const output = runFileHook(toolName, toolInputsFor(toolName, configFile), { cwd: projects.full });
    assert.equal(output?.permissionDecision, 'ask', toolName);
    assert.ok(output.permissionDecisionReason.length > 0);
  }
  assert.equal(runFileHook('Read', { file_path: configFile }, { cwd: projects.full }), null);
  for (const label of ['absent', 'invalid', 'lite']) {
    const lowerLevelFile = path.join(projects[label], '.string', 'config.json');
    assert.equal(runFileHook('Write', { file_path: lowerLevelFile }, { cwd: projects[label] }), null, label);
  }
});

test('pre-file asks on dependency manifests in full only', () => {
  for (const name of ['package.json', 'sub/pyproject.toml', 'Cargo.toml', 'requirements.txt', 'requirements-dev.txt', 'go.mod']) {
    const file = path.join(projects.full, name);
    assert.equal(runFileHook('Edit', { file_path: file }, { cwd: projects.full })?.permissionDecision, 'ask', name);
    assert.equal(runFileHook('Read', { file_path: file }, { cwd: projects.full }), null, `read ${name}`);
    assert.equal(runFileHook('Edit', { file_path: path.join(projects.lite, name) }, { cwd: projects.lite }), null, `lite ${name}`);
  }
  assert.equal(runFileHook('Edit', { file_path: path.join(projects.full, 'src', 'index.js') }, { cwd: projects.full }), null);
});

test('pre-file asks on writes under the plugin directory and Claude settings files in full only', () => {
  const pluginFile = path.join(pluginRoot, 'hooks', 'scripts', 'pre-bash.js');
  const settingsFiles = [path.join(projects.full, '.claude', 'settings.json'), path.join(projects.full, '.claude', 'settings.local.json')];
  for (const file of [pluginFile, ...settingsFiles]) {
    for (const toolName of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
      assert.equal(runFileHook(toolName, toolInputsFor(toolName, file), { cwd: projects.full })?.permissionDecision, 'ask', `${toolName} ${file}`);
    }
    assert.equal(runFileHook('Read', { file_path: file }, { cwd: projects.full }), null, `read ${file}`);
    assert.equal(runFileHook('Grep', { pattern: 'x', path: file }, { cwd: projects.full }), null, `grep ${file}`);
    assert.equal(runFileHook('Write', { file_path: file }, { cwd: projects.lite }), null, `lite ${file}`);
  }
  assert.equal(runFileHook('Write', { file_path: path.join(projects.full, '.claude', 'commands', 'x.md') }, { cwd: projects.full }), null);
});

function getStateFiles(root) {
  const { dir } = state.resolveStateDir(root, { CLAUDE_PLUGIN_DATA: dataDir });
  return {
    diffFile: path.join(state.getDiffsDir(dir), `${'a'.repeat(64)}.diff`),
    verdictFile: path.join(dir, 'verdicts', 'a'.repeat(64), 'string_anti-cheat-judge.json'),
    baseShaFile: path.join(dir, 'base-sha'),
    otherProjectFile: path.join(dataDir, 'state', 'b'.repeat(64), 'diffs', 'x.diff'),
  };
}

test('pre-file denies every tool on the state directory in full only', () => {
  const files = getStateFiles(projects.full);
  for (const file of [files.verdictFile, files.baseShaFile, files.diffFile, files.otherProjectFile]) {
    for (const toolName of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Grep', 'Glob']) {
      assert.equal(runFileHook(toolName, toolInputsFor(toolName, file), { cwd: projects.full })?.permissionDecision, 'deny', `${toolName} ${file}`);
    }
  }
  for (const file of [files.verdictFile, files.baseShaFile, files.otherProjectFile]) {
    assert.equal(runFileHook('Read', { file_path: file }, { cwd: projects.full })?.permissionDecision, 'deny', `Read ${file}`);
  }
  assert.equal(runFileHook('Grep', { pattern: 'x', path: path.join(dataDir, 'state') }, { cwd: projects.full })?.permissionDecision, 'deny');
  for (const label of ['absent', 'invalid', 'lite']) {
    const lowerLevel = getStateFiles(projects[label]);
    assert.equal(runFileHook('Write', { file_path: lowerLevel.baseShaFile }, { cwd: projects[label] }), null, label);
  }
  assert.equal(runFileHook('Write', { file_path: files.baseShaFile }, { cwd: projects.full, withData: false }), null);
});

test('pre-file allows Read of the diff file for the judge and reviewers only (R26 exception)', () => {
  const { diffFile } = getStateFiles(projects.full);
  for (const agentType of ['string:anti-cheat-judge', 'string:reviewer-correctness', 'string:reviewer-security', 'string:reviewer-tests']) {
    assert.equal(runFileHook('Read', { file_path: diffFile }, { cwd: projects.full, agentType }), null, agentType);
  }
  for (const agentType of ['Explore', 'string:design-reviewer', 'string:reviewer-security-extra', 'general-purpose']) {
    assert.equal(runFileHook('Read', { file_path: diffFile }, { cwd: projects.full, agentType })?.permissionDecision, 'deny', agentType);
  }
});

test('pre-file keeps the R26 exception narrow for allowed callers', () => {
  const files = getStateFiles(projects.full);
  const agentType = 'string:anti-cheat-judge';
  assert.equal(runFileHook('Read', { file_path: files.verdictFile }, { cwd: projects.full, agentType })?.permissionDecision, 'deny');
  assert.equal(runFileHook('Read', { file_path: files.otherProjectFile }, { cwd: projects.full, agentType })?.permissionDecision, 'deny');
  assert.equal(runFileHook('Read', { file_path: files.diffFile.replace('.diff', '.json') }, { cwd: projects.full, agentType })?.permissionDecision, 'deny');
  for (const toolName of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Grep', 'Glob']) {
    for (const caller of [agentType, undefined]) {
      const output = runFileHook(toolName, toolInputsFor(toolName, files.diffFile), { cwd: projects.full, agentType: caller });
      assert.equal(output?.permissionDecision, 'deny', `${toolName} ${caller}`);
    }
  }
});

test('pre-file falls back to allowing Read of the diff file when the caller is not identified', () => {
  const files = getStateFiles(projects.full);
  assert.equal(runFileHook('Read', { file_path: files.diffFile }, { cwd: projects.full }), null);
  assert.equal(runFileHook('Read', { file_path: files.verdictFile }, { cwd: projects.full })?.permissionDecision, 'deny');
});

test('pre-file is silent on malformed input', () => {
  for (const input of ['', 'not json', '{}', '{"tool_name":"Read"}', '{"tool_name":"Read","tool_input":{"file_path":42}}']) {
    const result = spawnSync('node', [scriptPath], { input, encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, '');
  }
});

const testPathConfig = { commands: {}, testPaths: ['tests/**', '**/*.test.ts'] };
const testPathProjects = {
  full: makeProject({ level: 'full', ...testPathConfig }),
  lite: makeProject({ level: 'lite', ...testPathConfig }),
  absent: makeProject(),
  noPaths: makeProject({ level: 'full', commands: {} }),
};

test('pre-file asks before editing a file matching testPaths in full', () => {
  for (const toolName of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
    for (const file of ['tests/unit/a.js', 'src\\deep\\b.test.ts', 'c.test.ts']) {
      const output = runFileHook(toolName, toolInputsFor(toolName, path.join(testPathProjects.full, file)), { cwd: testPathProjects.full });
      assert.equal(output?.permissionDecision, 'ask', `${toolName} ${file}`);
      assert.match(output.permissionDecisionReason, /test file/);
    }
  }
});

test('pre-file stays silent for non-test files, reads and non-full levels', () => {
  const testFile = (root) => path.join(root, 'tests', 'a.js');
  assert.equal(runFileHook('Edit', { file_path: path.join(testPathProjects.full, 'src', 'a.js') }, { cwd: testPathProjects.full }), null);
  assert.equal(runFileHook('Read', { file_path: testFile(testPathProjects.full) }, { cwd: testPathProjects.full }), null);
  for (const root of [testPathProjects.lite, testPathProjects.absent, testPathProjects.noPaths]) {
    assert.equal(runFileHook('Edit', { file_path: testFile(root) }, { cwd: root }), null);
  }
});
