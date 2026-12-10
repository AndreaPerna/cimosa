'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const state = require('../../hooks/scripts/lib/state');

const scriptPath = path.join(__dirname, '..', '..', 'hooks', 'scripts', 'pre-file.js');
const makeTempDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-file-'));

function makeProject(config) {
  const root = makeTempDirectory();
  if (config !== undefined) {
    fs.mkdirSync(path.join(root, '.cimosa'));
    fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), typeof config === 'string' ? config : JSON.stringify(config));
  }
  return root;
}

const pluginRoot = makeTempDirectory();
const dataDir = makeTempDirectory();

function runFileHook(toolName, toolInput, { cwd, agentType, withData = true, env: extraEnv } = {}) {
  const env = { ...process.env, CLAUDE_PLUGIN_ROOT: pluginRoot, ...extraEnv };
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
        assert.equal(runFileHook(toolName, toolInputsFor(toolName, path.join(root, file)), { cwd: root, agentType: 'cimosa:needle' }), null, `${toolName} ${file}`);
      }
    }
    assert.equal(runFileHook('Grep', { pattern: 'api\\.key|\\.pem|id_rsa' }, { cwd: root, agentType: 'cimosa:needle' }), null);
    assert.equal(runFileHook('Glob', { pattern: '**/*.js' }, { cwd: root }), null);
    assert.equal(runFileHook('Read', { file_path: 'src/index.js' }, { cwd: root, agentType: 'cimosa:needle' }), null);
  });
}

test('pre-file denies Glob patterns and Grep globs that target sensitive files', () => {
  const cwd = projects.lite;
  assert.equal(runFileHook('Glob', { pattern: '**/*.pem' }, { cwd })?.permissionDecision, 'deny');
  assert.equal(runFileHook('Glob', { pattern: '**/.env' }, { cwd })?.permissionDecision, 'deny');
  assert.equal(runFileHook('Grep', { pattern: 'x', glob: '*.key' }, { cwd })?.permissionDecision, 'deny');
});

test('pre-file asks on config changes at every level, and never on reads', () => {
  const configFile = path.join(projects.full, '.cimosa', 'config.json');
  for (const toolName of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
    const output = runFileHook(toolName, toolInputsFor(toolName, configFile), { cwd: projects.full });
    assert.equal(output?.permissionDecision, 'ask', toolName);
    assert.ok(output.permissionDecisionReason.length > 0);
  }
  assert.equal(runFileHook('Read', { file_path: configFile }, { cwd: projects.full }), null);
  for (const label of ['absent', 'invalid', 'lite']) {
    const lowerLevelFile = path.join(projects[label], '.cimosa', 'config.json');
    assert.equal(runFileHook('Write', { file_path: lowerLevelFile }, { cwd: projects[label] })?.permissionDecision, 'ask', label);
    assert.equal(runFileHook('Read', { file_path: lowerLevelFile }, { cwd: projects[label] }), null, label);
  }
});

test('pre-file makes no decision on dependency manifests written by the needle', () => {
  for (const name of ['package.json', 'sub/pyproject.toml', 'Cargo.toml', 'requirements.txt', 'requirements-dev.txt', 'go.mod', 'src/Raggy/Raggy.csproj']) {
    for (const label of ['lite', 'full']) {
      const file = path.join(projects[label], name);
      for (const toolName of ['Edit', 'Write', 'MultiEdit', 'Read']) assert.equal(runFileHook(toolName, { file_path: file }, { cwd: projects[label], agentType: 'cimosa:needle' }), null, `${label} ${toolName} ${name}`);
    }
  }
  assert.equal(runFileHook('Edit', { file_path: path.join(projects.full, 'src', 'index.js') }, { cwd: projects.full, agentType: 'cimosa:needle' }), null);
});

test('pre-file asks on writes under the plugin directory, Claude settings and agent files in full only', () => {
  const pluginFile = path.join(pluginRoot, 'hooks', 'scripts', 'pre-bash.js');
  const settingsFiles = [path.join(projects.full, '.claude', 'settings.json'), path.join(projects.full, '.claude', 'settings.local.json'), path.join(projects.full, '.claude', 'agents', 'team', 'reviewer.md')];
  for (const file of [pluginFile, ...settingsFiles]) {
    for (const toolName of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
      assert.equal(runFileHook(toolName, toolInputsFor(toolName, file), { cwd: projects.full, agentType: 'cimosa:needle' })?.permissionDecision, 'ask', `${toolName} ${file}`);
    }
    assert.equal(runFileHook('Read', { file_path: file }, { cwd: projects.full, agentType: 'cimosa:needle' }), null, `read ${file}`);
    assert.equal(runFileHook('Grep', { pattern: 'x', path: file }, { cwd: projects.full, agentType: 'cimosa:needle' }), null, `grep ${file}`);
    assert.equal(runFileHook('Write', { file_path: file }, { cwd: projects.lite, agentType: 'cimosa:needle' }), null, `lite ${file}`);
  }
  assert.equal(runFileHook('Write', { file_path: path.join(projects.full, '.claude', 'commands', 'x.md') }, { cwd: projects.full, agentType: 'cimosa:needle' }), null);
  assert.equal(runFileHook('Edit', { file_path: pluginFile }, { cwd: projects.full })?.permissionDecision, 'ask');
});

function getStateFiles(root) {
  const { dir } = state.resolveStateDir(root, { CLAUDE_PLUGIN_DATA: dataDir });
  return {
    diffFile: path.join(state.getDiffsDir(dir), `${'a'.repeat(64)}.diff`),
    verdictFile: path.join(dir, 'verdicts', 'a'.repeat(64), 'cimosa_anti-cheat-judge.json'),
    baseShaFile: path.join(dir, 'base-sha'),
    otherProjectFile: path.join(dataDir, 'state', 'b'.repeat(64), 'diffs', 'x.diff'),
  };
}

test('pre-file denies every tool on the state directory, from a project at any level', () => {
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
    for (const file of [getStateFiles(projects[label]).baseShaFile, files.baseShaFile, files.verdictFile]) {
      assert.equal(runFileHook('Write', { file_path: file }, { cwd: projects[label] })?.permissionDecision, 'deny', `${label} ${file}`);
    }
  }
  assert.equal(runFileHook('Write', { file_path: files.baseShaFile }, { cwd: projects.full, withData: false }), null);
});

test('pre-file allows Read of the diff file for the judge and reviewers only (R26 exception)', () => {
  const { diffFile } = getStateFiles(projects.full);
  for (const agentType of ['cimosa:anti-cheat-judge', 'cimosa:reviewer-correctness', 'cimosa:reviewer-tests']) {
    assert.equal(runFileHook('Read', { file_path: diffFile }, { cwd: projects.full, agentType }), null, agentType);
  }
  for (const agentType of ['Explore', 'cimosa:design-reviewer', 'cimosa:reviewer-correctness-extra', 'general-purpose']) {
    assert.equal(runFileHook('Read', { file_path: diffFile }, { cwd: projects.full, agentType })?.permissionDecision, 'deny', agentType);
  }
});

test('pre-file keeps the R26 exception narrow for allowed callers', () => {
  const files = getStateFiles(projects.full);
  const agentType = 'cimosa:anti-cheat-judge';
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

test('pre-file blocks the call when its input cannot be read', () => {
  for (const input of ['', 'not json', 'null', '42']) {
    const result = spawnSync('node', [scriptPath], { input, encoding: 'utf8' });
    assert.equal(result.status, 2, input);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /cimosa security hook failed/);
  }
});

test('pre-file blocks the call when the check itself throws', () => {
  const input = JSON.stringify({ cwd: 42, tool_name: 'Read', tool_input: { file_path: 'a.js' } });
  const result = spawnSync('node', [scriptPath], { input, encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /cimosa security hook failed/);
});

// Junctions need no privilege on Windows; the type is ignored elsewhere.
const linkDirectory = (target, link) => fs.symlinkSync(target, link, 'junction');

test('pre-file denies sensitive files reached through a linked directory', () => {
  const root = makeProject();
  fs.mkdirSync(path.join(root, 'real', '.git'), { recursive: true });
  fs.writeFileSync(path.join(root, 'real', '.git', 'config'), 'x');
  linkDirectory(path.join(root, 'real', '.git'), path.join(root, 'linked'));
  for (const toolName of ['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Grep', 'Glob']) {
    for (const file of ['linked/config', 'linked/new/file']) {
      assert.equal(runFileHook(toolName, toolInputsFor(toolName, path.join(root, file)), { cwd: root })?.permissionDecision, 'deny', `${toolName} ${file}`);
    }
  }
  assert.equal(runFileHook('Glob', { pattern: 'linked/*' }, { cwd: root })?.permissionDecision, 'deny');
  assert.equal(runFileHook('Read', { file_path: 'linked/config' }, { cwd: root })?.permissionDecision, 'deny');
});

test('pre-file follows file links, even to a missing target, and allows links to ordinary files', (context) => {
  const root = makeProject();
  fs.writeFileSync(path.join(root, '.env'), 'x');
  fs.writeFileSync(path.join(root, 'plain.txt'), 'x');
  try {
    fs.symlinkSync('.env', path.join(root, 'notes.txt'));
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    context.skip('file symlinks need a privilege on this machine');
    return;
  }
  fs.symlinkSync('.env.local', path.join(root, 'dangling.txt'));
  fs.symlinkSync('plain.txt', path.join(root, 'ordinary.txt'));
  fs.symlinkSync('loop-b', path.join(root, 'loop-a'));
  fs.symlinkSync('loop-a', path.join(root, 'loop-b'));
  assert.equal(runFileHook('Read', { file_path: path.join(root, 'notes.txt') }, { cwd: root })?.permissionDecision, 'deny');
  assert.equal(runFileHook('Write', { file_path: path.join(root, 'dangling.txt') }, { cwd: root })?.permissionDecision, 'deny');
  assert.equal(runFileHook('Read', { file_path: path.join(root, 'ordinary.txt') }, { cwd: root, agentType: 'cimosa:needle' }), null);
  assert.equal(runFileHook('Read', { file_path: path.join(root, 'loop-a') }, { cwd: root, agentType: 'cimosa:needle' }), null);
});

test('pre-file applies the full level protections through links, in both directions', () => {
  const root = makeProject({ level: 'full' });
  linkDirectory(path.join(root, '.cimosa'), path.join(root, 'linked-config'));
  assert.equal(runFileHook('Edit', { file_path: path.join(root, 'linked-config', 'config.json') }, { cwd: root })?.permissionDecision, 'ask');

  const dotfiles = makeTempDirectory();
  fs.writeFileSync(path.join(dotfiles, 'settings.json'), '{}');
  linkDirectory(dotfiles, path.join(root, '.claude'));
  assert.equal(runFileHook('Edit', { file_path: path.join(root, '.claude', 'settings.json') }, { cwd: root, agentType: 'cimosa:needle' })?.permissionDecision, 'ask');

  const { baseShaFile } = getStateFiles(root);
  fs.mkdirSync(path.dirname(baseShaFile), { recursive: true });
  linkDirectory(path.dirname(baseShaFile), path.join(root, 'linked-state'));
  assert.equal(runFileHook('Write', { file_path: path.join(root, 'linked-state', 'base-sha') }, { cwd: root })?.permissionDecision, 'deny');
});

test('pre-file is silent on input without a usable path', () => {
  for (const input of ['{}', '{"tool_name":"Read"}', '{"tool_name":"Read","tool_input":{"file_path":42}}']) {
    const result = spawnSync('node', [scriptPath], { input, encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, '');
  }
});

test('pre-file makes no decision on files matching testPaths, but still asks for protected files among them', () => {
  const root = makeProject({ level: 'full', commands: {}, testPaths: ['tests/**', '**/*.test.ts', '.claude/**'] });
  for (const toolName of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Read']) {
    for (const file of ['tests/unit/a.js', 'src/deep/b.test.ts', 'c.test.ts']) {
      assert.equal(runFileHook(toolName, toolInputsFor(toolName, path.join(root, file)), { cwd: root, agentType: 'cimosa:needle' }), null, `${toolName} ${file}`);
    }
  }
  assert.equal(runFileHook('Edit', { file_path: path.join(root, '.claude', 'settings.json') }, { cwd: root, agentType: 'cimosa:needle' })?.permissionDecision, 'ask');
});

test('pre-file denies globs aimed at sensitive files, however they are written', () => {
  const cwd = projects.lite;
  const aimed = [
    '.env*', '**/.env*', '.en?', '.e[n]v', '[.]env', '{.env,x}', '.{env,envrc}', '*.{pem,key}', '*.{js,{pem,ts}}', '*.pe[m]', '*.ke?', 'id_*', 'cred*', '**/cred*.json', 'src/**/*.PEM',
    '*.js .env*', '*.js,*.pem', '!*.js .env', '.g?t/config', '.git/**', '**/.gi[t]/**',
  ];
  for (const glob of aimed) {
    assert.equal(runFileHook('Grep', { pattern: 'x', glob }, { cwd })?.permissionDecision, 'deny', `Grep ${glob}`);
    if (!/[ !]|s,/.test(glob)) assert.equal(runFileHook('Glob', { pattern: glob }, { cwd })?.permissionDecision, 'deny', `Glob ${glob}`);
  }
  const ordinary = [
    '*', '**', '**/*', '*.*', '.*', '*.js', '*.{js,ts}', '*.[jt]s', '*.json', '**/*.json', '*.p*', 'c*', 'c*.json', 'i*', '[a-z]*', '.env.example', '.github/**', '.git*', 'src/*/index.?s', '!.env', '!*.pem', '!.env *.js', '*.md,*.txt', 'key*', '*key*.ts',
  ];
  for (const glob of ordinary) {
    assert.equal(runFileHook('Grep', { pattern: 'x', glob }, { cwd, agentType: 'cimosa:needle' }), null, `Grep ${glob}`);
    if (!/[ !]/.test(glob)) assert.equal(runFileHook('Glob', { pattern: glob }, { cwd }), null, `Glob ${glob}`);
  }
});

test('pre-file blocks a glob with too many alternatives to check', () => {
  const payload = { cwd: projects.lite, tool_name: 'Grep', tool_input: { pattern: 'x', glob: '{a,b}'.repeat(30) } };
  assert.equal(spawnSync('node', [scriptPath], { input: JSON.stringify(payload), encoding: 'utf8' }).status, 2);
});

test('pre-file reads a leading ~ as the home directory', () => {
  const home = makeTempDirectory();
  const options = { cwd: projects.full, env: { HOME: home, USERPROFILE: home } };
  fs.mkdirSync(path.join(home, 'real', '.git'), { recursive: true });
  linkDirectory(path.join(home, 'real', '.git'), path.join(home, 'linked'));
  assert.equal(runFileHook('Read', { file_path: '~/linked/config' }, options)?.permissionDecision, 'deny');
  assert.equal(runFileHook('Grep', { pattern: 'x', path: '~/linked' }, options)?.permissionDecision, 'deny');
  linkDirectory(dataDir, path.join(home, 'data'));
  assert.equal(runFileHook('Write', { file_path: '~/data/state/x/base-sha' }, options)?.permissionDecision, 'deny');
  assert.equal(runFileHook('Read', { file_path: '~/notes.txt' }, options), null);
});

test('the main session cannot edit project files except documents and exempt config files; subagents can', () => {
  for (const level of ['lite', 'full']) {
    const root = makeProject({ level, testPaths: ['tests/**'] });
    const outside = makeTempDirectory();
    fs.mkdirSync(path.join(root, 'src'));
    linkDirectory(path.join(root, 'src'), path.join(outside, 'into-project'));
    const denied = ['src/index.js', 'tests/a.test.js', 'package.json', '.gitignore', 'skills/x/SKILL.md', 'CLAUDE.md', 'tests/notes.md', 'docs/../src/a.js'];
    for (const toolName of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
      for (const file of denied) {
        const output = runFileHook(toolName, toolInputsFor(toolName, path.join(root, file)), { cwd: root });
        assert.equal(output?.permissionDecision, 'deny', `${level} ${toolName} ${file}`);
        assert.match(output.permissionDecisionReason, /cimosa:needle/);
      }
      assert.equal(runFileHook(toolName, toolInputsFor(toolName, 'src/relative.js'), { cwd: root })?.permissionDecision, 'deny', `${level} ${toolName} relative`);
      assert.equal(runFileHook(toolName, toolInputsFor(toolName, path.join(outside, 'into-project', 'a.js')), { cwd: root })?.permissionDecision, 'deny', `${level} ${toolName} link`);
      for (const file of ['README.md', 'docs/plans/x/plan.md', 'CHANGELOG.md']) assert.equal(runFileHook(toolName, toolInputsFor(toolName, path.join(root, file)), { cwd: root }), null, `${level} ${toolName} ${file}`);
      assert.equal(runFileHook(toolName, toolInputsFor(toolName, path.join(outside, 'scratch.js')), { cwd: root }), null, `${level} ${toolName} outside`);
      assert.equal(runFileHook(toolName, toolInputsFor(toolName, path.join(root, '.cimosa', 'config.json')), { cwd: root })?.permissionDecision, 'ask', `${level} ${toolName} config`);
      for (const agentType of ['cimosa:needle', 'general-purpose']) {
        assert.equal(runFileHook(toolName, toolInputsFor(toolName, path.join(root, 'src', 'index.js')), { cwd: root, agentType }), null, `${level} ${toolName} ${agentType}`);
      }
    }
    assert.equal(runFileHook('Read', { file_path: path.join(root, 'src', 'index.js') }, { cwd: root, agentType: 'cimosa:needle' }), null);
  }
});

test('the main session cannot read project code or search the project; documents, exempt files, outside files and subagents are allowed', () => {
  for (const level of ['lite', 'full']) {
    const root = makeProject({ level, testPaths: ['tests/**'] });
    const outside = makeTempDirectory();
    const opts = { cwd: root };
    for (const file of ['src/index.js', 'tests/a.test.js', 'package.json', 'CLAUDE.md']) {
      const output = runFileHook('Read', { file_path: path.join(root, file) }, opts);
      assert.equal(output?.permissionDecision, 'deny', `${level} Read ${file}`);
      assert.match(output.permissionDecisionReason, /does not read code.*cimosa:needle/);
    }
    for (const input of [{ path: root }, { path: path.join(root, 'src') }, { path: 'src' }, {}, { glob: '*.md' }, { type: 'js' }]) {
      const output = runFileHook('Grep', { pattern: 'x', ...input }, opts);
      assert.equal(output?.permissionDecision, 'deny', `${level} Grep ${JSON.stringify(input)}`);
      assert.match(output.permissionDecisionReason, /cimosa:needle/);
    }
    for (const file of ['SPEC.md', 'README.md', 'docs/plans/x/plan.md', '.cimosa/config.json']) {
      assert.equal(runFileHook('Read', { file_path: path.join(root, file) }, opts), null, `${level} Read ${file}`);
      assert.equal(runFileHook('Grep', { pattern: 'x', path: path.join(root, file) }, opts), null, `${level} Grep ${file}`);
    }
    assert.equal(runFileHook('Read', { file_path: path.join(outside, 'a.js') }, opts), null);
    assert.equal(runFileHook('Grep', { pattern: 'x', path: outside }, opts), null);
    assert.equal(runFileHook('Glob', { pattern: '**/*.js' }, opts), null);
    assert.equal(runFileHook('Glob', { pattern: '*', path: path.join(root, 'src') }, opts), null);
    for (const agentType of ['cimosa:needle', 'Explore', 'general-purpose']) {
      assert.equal(runFileHook('Read', { file_path: path.join(root, 'src', 'index.js') }, { cwd: root, agentType }), null, agentType);
      assert.equal(runFileHook('Grep', { pattern: 'x' }, { cwd: root, agentType }), null, agentType);
      assert.equal(runFileHook('Grep', { pattern: 'x', path: root, glob: '*.js' }, { cwd: root, agentType }), null, agentType);
    }
  }
});
