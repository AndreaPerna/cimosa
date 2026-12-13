'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { run } = require('../../../hooks/scripts/pre-file');
const state = require('../../../hooks/scripts/lib/state');
const { makeTempDirectory, makeProject } = require('./fixtures');

const pluginRoot = makeTempDirectory();
const dataDir = makeTempDirectory();
const home = makeTempDirectory();
const env = { CLAUDE_PLUGIN_ROOT: pluginRoot, CLAUDE_PLUGIN_DATA: dataDir, HOME: home, USERPROFILE: home };

// Returns the hookSpecificOutput of the decision, or null. projectRoot is the cwd: no git runs here.
function decide(toolName, toolInput, { cwd, agentType, runEnv = env } = {}) {
  const input = { cwd, tool_name: toolName, tool_input: toolInput, ...(agentType && { agent_type: agentType }) };
  return run(input, { cwd, env: runEnv, projectRoot: cwd })?.hookSpecificOutput ?? null;
}
const decisionOf = (...args) => decide(...args)?.permissionDecision;

// D9: the config fallbacks are tested in config.test.js; the file rules take a config object and use these two levels.
const lite = makeProject({ level: 'lite' });
const full = makeProject({ level: 'full' });
const absent = makeProject();
const invalid = makeProject('{ not json');

const writeTools = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];
const allTools = ['Read', ...writeTools, 'Grep', 'Glob'];

function toolInputsFor(toolName, file) {
  if (toolName === 'NotebookEdit') return { notebook_path: file };
  if (toolName === 'Grep') return { pattern: 'anything', path: file };
  if (toolName === 'Glob') return { pattern: '**/*', path: file };
  return { file_path: file };
}

// Junctions need no privilege on Windows; the type is ignored elsewhere.
const linkDirectory = (target, link) => fs.symlinkSync(target, link, 'junction');

const needle = 'cimosa:needle';

const sensitiveFiles = ['.env', 'sub/.env.local', 'cert.pem', 'keys/server.key', 'id_rsa', 'id_rsa.pub', 'credentials.json', '.git/config', '.git/hooks/pre-commit'];
const ordinaryFiles = ['.env.example', '.env.sample', 'src/index.js', 'README.md', '.gitignore', '.github/workflows/ci.yml', 'package.json', 'src/key.js'];

// PF-01, PF-02: under every config state (D9: the config fallbacks are in config.test.js; these lists are cheap in process).
const configStates = { absent, invalid, lite, full };
for (const [label, root] of Object.entries(configStates)) {
  // PF-01
  for (const toolName of allTools) {
    for (const file of sensitiveFiles) {
      test(`PF-01 denies ${toolName} on ${file} (config ${label})`, () => {
        const output = decide(toolName, toolInputsFor(toolName, path.join(root, file)), { cwd: root });
        assert.equal(output?.permissionDecision, 'deny');
        assert.equal(output.hookEventName, 'PreToolUse');
      });
    }
  }

  // PF-02
  for (const toolName of ['Read', 'Grep', 'Glob']) {
    for (const file of ordinaryFiles) {
      test(`PF-02 is silent on ${toolName} ${file} (config ${label})`, () => assert.equal(decide(toolName, toolInputsFor(toolName, path.join(root, file)), { cwd: root, agentType: needle }), null));
    }
  }
  test(`PF-02 is silent on a Grep pattern without a path (config ${label})`, () => assert.equal(decide('Grep', { pattern: 'api\\.key|\\.pem|id_rsa' }, { cwd: root, agentType: needle }), null));
  test(`PF-02 is silent on a Glob without a path (config ${label})`, () => assert.equal(decide('Glob', { pattern: '**/*.js' }, { cwd: root }), null));
  test(`PF-02 is silent on a relative path (config ${label})`, () => assert.equal(decide('Read', { file_path: 'src/index.js' }, { cwd: root, agentType: needle }), null));
}

// PF-04
for (const [toolName, input] of [['Glob', { pattern: '**/*.pem' }], ['Glob', { pattern: '**/.env' }], ['Grep', { pattern: 'x', glob: '*.key' }]]) {
  test(`PF-04 denies ${toolName} ${JSON.stringify(input)}`, () => assert.equal(decisionOf(toolName, input, { cwd: lite }), 'deny'));
}

// PF-05
const configFile = (root) => path.join(root, '.cimosa', 'config.json');
for (const toolName of writeTools) {
  test(`PF-05 asks on ${toolName} of the config file in full`, () => {
    const output = decide(toolName, toolInputsFor(toolName, configFile(full)), { cwd: full });
    assert.equal(output?.permissionDecision, 'ask');
    assert.ok(output.permissionDecisionReason.length > 0);
  });
}
test('PF-05 never asks on Read of the config file', () => assert.equal(decide('Read', { file_path: configFile(full) }, { cwd: full }), null));
for (const [label, root] of Object.entries({ absent, invalid, lite })) {
  test(`PF-05 asks on Write of the config file below full (${label}), not on Read`, () => {
    assert.equal(decisionOf('Write', { file_path: configFile(root) }, { cwd: root }), 'ask');
    assert.equal(decide('Read', { file_path: configFile(root) }, { cwd: root }), null);
  });
}

// PF-06
const manifests = ['package.json', 'sub/pyproject.toml', 'Cargo.toml', 'requirements.txt', 'requirements-dev.txt', 'go.mod', 'src/Raggy/Raggy.csproj'];
for (const name of manifests) {
  for (const [label, root] of Object.entries({ lite, full })) {
    test(`PF-06 makes no decision on ${name} for the needle (${label})`, () => {
      for (const toolName of [...writeTools.slice(0, 3), 'Read']) assert.equal(decide(toolName, { file_path: path.join(root, name) }, { cwd: root, agentType: needle }), null, toolName);
    });
  }
}
test('PF-06 makes no decision on a source file for the needle in full', () => assert.equal(decide('Edit', { file_path: path.join(full, 'src', 'index.js') }, { cwd: full, agentType: needle }), null));

// PF-07
const pluginFile = path.join(pluginRoot, 'hooks', 'scripts', 'pre-bash.js');
const askFiles = [pluginFile, path.join(full, '.claude', 'settings.json'), path.join(full, '.claude', 'settings.local.json'), path.join(full, '.claude', 'agents', 'team', 'reviewer.md')];
for (const file of askFiles) {
  test(`PF-07 asks on writes to ${path.basename(file)} in full only; reads do not`, () => {
    for (const toolName of writeTools) assert.equal(decisionOf(toolName, toolInputsFor(toolName, file), { cwd: full, agentType: needle }), 'ask', toolName);
    assert.equal(decide('Read', { file_path: file }, { cwd: full, agentType: needle }), null, 'read');
    assert.equal(decide('Grep', { pattern: 'x', path: file }, { cwd: full, agentType: needle }), null, 'grep');
    assert.equal(decide('Write', { file_path: file }, { cwd: lite, agentType: needle }), null, 'lite');
  });
}
test('PF-07 makes no decision on other .claude folders', () => assert.equal(decide('Write', { file_path: path.join(full, '.claude', 'commands', 'x.md') }, { cwd: full, agentType: needle }), null));
test('PF-07 asks on a plugin directory write from the coordinator', () => assert.equal(decisionOf('Edit', { file_path: pluginFile }, { cwd: full }), 'ask'));

// PF-08..12
function getStateFiles(root) {
  const { dir } = state.resolveStateDir(root, { CLAUDE_PLUGIN_DATA: dataDir });
  return {
    diffFile: path.join(state.getDiffsDir(dir), `${'a'.repeat(64)}.diff`),
    verdictFile: path.join(dir, 'verdicts', 'a'.repeat(64), 'cimosa_anti-cheat-judge.json'),
    baseShaFile: path.join(dir, 'base-sha'),
    otherProjectFile: path.join(dataDir, 'state', 'b'.repeat(64), 'diffs', 'x.diff'),
  };
}
const stateFiles = getStateFiles(full);

for (const [name, file] of Object.entries(stateFiles)) {
  test(`PF-08 denies every tool but Read on the state file ${name}`, () => {
    for (const toolName of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Grep', 'Glob']) assert.equal(decisionOf(toolName, toolInputsFor(toolName, file), { cwd: full }), 'deny', toolName);
  });
}
for (const name of ['verdictFile', 'baseShaFile', 'otherProjectFile']) {
  test(`PF-08 denies Read of the state file ${name}`, () => assert.equal(decisionOf('Read', { file_path: stateFiles[name] }, { cwd: full }), 'deny'));
}
test('PF-08 denies Grep of the state root', () => assert.equal(decisionOf('Grep', { pattern: 'x', path: path.join(dataDir, 'state') }, { cwd: full }), 'deny'));
for (const [label, root] of Object.entries({ absent, invalid, lite })) {
  test(`PF-08 denies Write of state files from a project at ${label}`, () => {
    for (const file of [getStateFiles(root).baseShaFile, stateFiles.baseShaFile, stateFiles.verdictFile]) assert.equal(decisionOf('Write', { file_path: file }, { cwd: root }), 'deny', file);
  });
}
test('PF-09 decides no state path without a data directory', () => {
  const { CLAUDE_PLUGIN_DATA: ignored, ...withoutData } = env;
  assert.equal(decide('Write', { file_path: stateFiles.baseShaFile }, { cwd: full, runEnv: withoutData }), null);
});

for (const agentType of ['cimosa:anti-cheat-judge', 'cimosa:reviewer-correctness', 'cimosa:reviewer-tests']) {
  test(`PF-10 allows Read of the diff file for ${agentType}`, () => assert.equal(decide('Read', { file_path: stateFiles.diffFile }, { cwd: full, agentType }), null));
}
for (const agentType of ['Explore', 'cimosa:design-reviewer', 'cimosa:reviewer-correctness-extra', 'general-purpose']) {
  test(`PF-10 denies Read of the diff file for ${agentType}`, () => assert.equal(decisionOf('Read', { file_path: stateFiles.diffFile }, { cwd: full, agentType }), 'deny'));
}

const judge = 'cimosa:anti-cheat-judge';
test('PF-11 denies Read of a verdict file for the judge', () => assert.equal(decisionOf('Read', { file_path: stateFiles.verdictFile }, { cwd: full, agentType: judge }), 'deny'));
test('PF-11 denies Read of another project diff file for the judge', () => assert.equal(decisionOf('Read', { file_path: stateFiles.otherProjectFile }, { cwd: full, agentType: judge }), 'deny'));
test('PF-11 denies Read of a .json next to the diff file for the judge', () => assert.equal(decisionOf('Read', { file_path: stateFiles.diffFile.replace('.diff', '.json') }, { cwd: full, agentType: judge }), 'deny'));
for (const toolName of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Grep', 'Glob']) {
  for (const caller of [judge, undefined]) {
    test(`PF-11 denies ${toolName} on the diff file for ${caller ?? 'an unidentified caller'}`, () => assert.equal(decisionOf(toolName, toolInputsFor(toolName, stateFiles.diffFile), { cwd: full, agentType: caller }), 'deny'));
  }
}

test('PF-12 allows Read of the diff file when the caller is not identified', () => assert.equal(decide('Read', { file_path: stateFiles.diffFile }, { cwd: full }), null));
test('PF-12 denies Read of a verdict file when the caller is not identified', () => assert.equal(decisionOf('Read', { file_path: stateFiles.verdictFile }, { cwd: full }), 'deny'));

// PF-15
const linkedRoot = makeProject();
fs.mkdirSync(path.join(linkedRoot, 'real', '.git'), { recursive: true });
fs.writeFileSync(path.join(linkedRoot, 'real', '.git', 'config'), 'x');
linkDirectory(path.join(linkedRoot, 'real', '.git'), path.join(linkedRoot, 'linked'));
for (const toolName of allTools) {
  for (const file of ['linked/config', 'linked/new/file']) {
    test(`PF-15 denies ${toolName} on ${file} through a linked directory`, () => assert.equal(decisionOf(toolName, toolInputsFor(toolName, path.join(linkedRoot, file)), { cwd: linkedRoot }), 'deny'));
  }
}
test('PF-15 denies a Glob into a linked directory', () => assert.equal(decisionOf('Glob', { pattern: 'linked/*' }, { cwd: linkedRoot }), 'deny'));
test('PF-15 denies a relative Read through a linked directory', () => assert.equal(decisionOf('Read', { file_path: 'linked/config' }, { cwd: linkedRoot }), 'deny'));

// PF-16
function makeFileLinks(context) {
  const root = makeProject();
  fs.writeFileSync(path.join(root, '.env'), 'x');
  fs.writeFileSync(path.join(root, 'plain.txt'), 'x');
  try {
    fs.symlinkSync('.env', path.join(root, 'notes.txt'));
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    context.skip('file symlinks need a privilege on this machine');
    return null;
  }
  fs.symlinkSync('.env.local', path.join(root, 'dangling.txt'));
  fs.symlinkSync('plain.txt', path.join(root, 'ordinary.txt'));
  fs.symlinkSync('loop-b', path.join(root, 'loop-a'));
  fs.symlinkSync('loop-a', path.join(root, 'loop-b'));
  return root;
}
const fileLinkRows = [
  ['denies Read through a link to .env', 'Read', 'notes.txt', undefined, 'deny'],
  ['denies Write through a link to a missing .env.local', 'Write', 'dangling.txt', undefined, 'deny'],
  ['allows Read through a link to an ordinary file', 'Read', 'ordinary.txt', needle, undefined],
  ['allows Read of a link loop', 'Read', 'loop-a', needle, undefined],
];
for (const [name, toolName, file, agentType, expected] of fileLinkRows) {
  test(`PF-16 ${name}`, (context) => {
    const root = makeFileLinks(context);
    if (root) assert.equal(decisionOf(toolName, { file_path: path.join(root, file) }, { cwd: root, agentType }), expected);
  });
}

// PF-17
test('PF-17 asks on the config file reached through a link', () => {
  const root = makeProject({ level: 'full' });
  linkDirectory(path.join(root, '.cimosa'), path.join(root, 'linked-config'));
  assert.equal(decisionOf('Edit', { file_path: path.join(root, 'linked-config', 'config.json') }, { cwd: root }), 'ask');
});
test('PF-17 asks on settings when .claude is a link', () => {
  const root = makeProject({ level: 'full' });
  const dotfiles = makeTempDirectory();
  fs.writeFileSync(path.join(dotfiles, 'settings.json'), '{}');
  linkDirectory(dotfiles, path.join(root, '.claude'));
  assert.equal(decisionOf('Edit', { file_path: path.join(root, '.claude', 'settings.json') }, { cwd: root, agentType: needle }), 'ask');
});
test('PF-17 denies the state directory reached through a link', () => {
  const root = makeProject({ level: 'full' });
  const { baseShaFile } = getStateFiles(root);
  fs.mkdirSync(path.dirname(baseShaFile), { recursive: true });
  linkDirectory(path.dirname(baseShaFile), path.join(root, 'linked-state'));
  assert.equal(decisionOf('Write', { file_path: path.join(root, 'linked-state', 'base-sha') }, { cwd: root }), 'deny');
});

// PF-18: run takes no process.exit; no usable path is a null decision.
for (const input of [{}, { tool_name: 'Read' }, { tool_name: 'Read', tool_input: { file_path: 42 } }]) {
  test(`PF-18 gives no decision on ${JSON.stringify(input)}`, () => assert.equal(run(input, { cwd: lite, env, projectRoot: lite }), null));
}

// PF-19
const testPathsProject = makeProject({ level: 'full', commands: {}, testPaths: ['tests/**', '**/*.test.ts', '.claude/**'] });
for (const toolName of [...writeTools, 'Read']) {
  for (const file of ['tests/unit/a.js', 'src/deep/b.test.ts', 'c.test.ts']) {
    test(`PF-19 makes no decision on ${toolName} ${file} under testPaths`, () => assert.equal(decide(toolName, toolInputsFor(toolName, path.join(testPathsProject, file)), { cwd: testPathsProject, agentType: needle }), null));
  }
}
test('PF-19 still asks on a protected file under testPaths', () => assert.equal(decisionOf('Edit', { file_path: path.join(testPathsProject, '.claude', 'settings.json') }, { cwd: testPathsProject, agentType: needle }), 'ask'));

// PF-20, PF-21
const aimedGlobs = [
  '.env*', '**/.env*', '.en?', '.e[n]v', '[.]env', '{.env,x}', '.{env,envrc}', '*.{pem,key}', '*.{js,{pem,ts}}', '*.pe[m]', '*.ke?', 'id_*', 'cred*', '**/cred*.json', 'src/**/*.PEM',
  '*.js .env*', '*.js,*.pem', '!*.js .env', '.g?t/config', '.git/**', '**/.gi[t]/**',
];
const ordinaryGlobs = [
  '*', '**', '**/*', '*.*', '.*', '*.js', '*.{js,ts}', '*.[jt]s', '*.json', '**/*.json', '*.p*', 'c*', 'c*.json', 'i*', '[a-z]*', '.env.example', '.github/**', '.git*', 'src/*/index.?s', '!.env', '!*.pem', '!.env *.js', '*.md,*.txt', 'key*', '*key*.ts',
];
// Only a Grep glob can be a space or comma list, or start with `!`; a Glob pattern is a single glob, so these rows stay Grep-only.
const grepOnlyGlobs = new Set(['*.js .env*', '*.js,*.pem', '!*.js .env', '!.env', '!*.pem', '!.env *.js']);
for (const glob of aimedGlobs) {
  test(`PF-20 denies the Grep glob ${glob}`, () => assert.equal(decisionOf('Grep', { pattern: 'x', glob }, { cwd: lite }), 'deny'));
  if (!grepOnlyGlobs.has(glob)) test(`PF-20 denies the Glob pattern ${glob}`, () => assert.equal(decisionOf('Glob', { pattern: glob }, { cwd: lite }), 'deny'));
}
for (const glob of ordinaryGlobs) {
  test(`PF-21 is silent on the Grep glob ${glob}`, () => assert.equal(decide('Grep', { pattern: 'x', glob }, { cwd: lite, agentType: needle }), null));
  if (!grepOnlyGlobs.has(glob)) test(`PF-21 is silent on the Glob pattern ${glob}`, () => assert.equal(decide('Glob', { pattern: glob }, { cwd: lite }), null));
}

// PF-22: the throw becomes exit 2 in the wrapper (PF-14, smoke).
test('PF-22 throws on a glob with too many alternatives to check', () => assert.throws(() => decide('Grep', { pattern: 'x', glob: '{a,b}'.repeat(30) }, { cwd: lite }), { message: /too many alternatives/ }));

// PF-23: the owner of the leading-tilde rule, with the home taken from env (homeDirOf is tested in match.test.js).
const tildeHome = makeTempDirectory();
const tildeEnv = { ...env, HOME: tildeHome, USERPROFILE: tildeHome };
fs.mkdirSync(path.join(tildeHome, 'real', '.git'), { recursive: true });
linkDirectory(path.join(tildeHome, 'real', '.git'), path.join(tildeHome, 'linked'));
linkDirectory(dataDir, path.join(tildeHome, 'data'));
test('PF-23 reads ~/linked/config through a link as a sensitive file', () => assert.equal(decisionOf('Read', { file_path: '~/linked/config' }, { cwd: full, runEnv: tildeEnv }), 'deny'));
test('PF-23 denies a Grep of ~/linked', () => assert.equal(decisionOf('Grep', { pattern: 'x', path: '~/linked' }, { cwd: full, runEnv: tildeEnv }), 'deny'));
test('PF-23 denies a Write to the state directory through ~/data', () => assert.equal(decisionOf('Write', { file_path: '~/data/state/x/base-sha' }, { cwd: full, runEnv: tildeEnv }), 'deny'));
test('PF-23 is silent on ~/notes.txt', () => assert.equal(decide('Read', { file_path: '~/notes.txt' }, { cwd: full, runEnv: tildeEnv }), null));

// PF-24, PF-25, PF-26..28: the coordinator is a call without agent_type.
for (const level of ['lite', 'full']) {
  const root = makeProject({ level, testPaths: ['tests/**'] });
  const outside = makeTempDirectory();
  fs.mkdirSync(path.join(root, 'src'));
  linkDirectory(path.join(root, 'src'), path.join(outside, 'into-project'));
  const opts = { cwd: root };

  const deniedWrites = ['src/index.js', 'tests/a.test.js', 'package.json', '.gitignore', 'skills/x/SKILL.md', 'CLAUDE.md', 'tests/notes.md', 'docs/../src/a.js'];
  for (const toolName of writeTools) {
    for (const file of deniedWrites) {
      test(`PF-24 (${level}) the coordinator cannot ${toolName} ${file}`, () => {
        const output = decide(toolName, toolInputsFor(toolName, path.join(root, file)), opts);
        assert.equal(output?.permissionDecision, 'deny');
        assert.match(output.permissionDecisionReason, /cimosa:needle/);
      });
    }
    test(`PF-24 (${level}) the coordinator cannot ${toolName} a relative path`, () => assert.equal(decisionOf(toolName, toolInputsFor(toolName, 'src/relative.js'), opts), 'deny'));
    test(`PF-24 (${level}) the coordinator cannot ${toolName} through a link into the project`, () => assert.equal(decisionOf(toolName, toolInputsFor(toolName, path.join(outside, 'into-project', 'a.js')), opts), 'deny'));
    for (const file of ['README.md', 'docs/plans/x/plan.md', 'CHANGELOG.md']) {
      test(`PF-25 (${level}) the coordinator can ${toolName} ${file}`, () => assert.equal(decide(toolName, toolInputsFor(toolName, path.join(root, file)), opts), null));
    }
    test(`PF-25 (${level}) the coordinator can ${toolName} a file outside the project`, () => assert.equal(decide(toolName, toolInputsFor(toolName, path.join(outside, 'scratch.js')), opts), null));
    test(`PF-25 (${level}) ${toolName} of the config file asks`, () => assert.equal(decisionOf(toolName, toolInputsFor(toolName, configFile(root)), opts), 'ask'));
    for (const agentType of [needle, 'general-purpose']) {
      test(`PF-25 (${level}) ${agentType} can ${toolName} a source file`, () => assert.equal(decide(toolName, toolInputsFor(toolName, path.join(root, 'src', 'index.js')), { cwd: root, agentType }), null));
    }
  }
  test(`PF-25 (${level}) the needle can Read a source file`, () => assert.equal(decide('Read', { file_path: path.join(root, 'src', 'index.js') }, { cwd: root, agentType: needle }), null));

  for (const file of ['src/index.js', 'tests/a.test.js', 'package.json', 'CLAUDE.md']) {
    test(`PF-26 (${level}) the coordinator cannot Read ${file}`, () => {
      const output = decide('Read', { file_path: path.join(root, file) }, opts);
      assert.equal(output?.permissionDecision, 'deny');
      assert.match(output.permissionDecisionReason, /does not read code.*cimosa:needle/);
    });
  }
  for (const input of [{ path: root }, { path: path.join(root, 'src') }, { path: 'src' }, {}, { glob: '*.md' }, { type: 'js' }]) {
    test(`PF-27 (${level}) the coordinator cannot Grep ${JSON.stringify(input).replaceAll(root.replaceAll('\\', '\\\\'), '<root>')}`, () => {
      const output = decide('Grep', { pattern: 'x', ...input }, opts);
      assert.equal(output?.permissionDecision, 'deny');
      assert.match(output.permissionDecisionReason, /cimosa:needle/);
    });
  }
  for (const file of ['SPEC.md', 'README.md', 'docs/plans/x/plan.md', '.cimosa/config.json']) {
    test(`PF-28 (${level}) the coordinator can Read and Grep ${file}`, () => {
      assert.equal(decide('Read', { file_path: path.join(root, file) }, opts), null, 'Read');
      assert.equal(decide('Grep', { pattern: 'x', path: path.join(root, file) }, opts), null, 'Grep');
    });
  }
  test(`PF-28 (${level}) the coordinator can Read a file outside the project`, () => assert.equal(decide('Read', { file_path: path.join(outside, 'a.js') }, opts), null));
  test(`PF-28 (${level}) the coordinator can Grep a folder outside the project`, () => assert.equal(decide('Grep', { pattern: 'x', path: outside }, opts), null));
  test(`PF-28 (${level}) the coordinator can Glob`, () => {
    assert.equal(decide('Glob', { pattern: '**/*.js' }, opts), null);
    assert.equal(decide('Glob', { pattern: '*', path: path.join(root, 'src') }, opts), null);
  });
  for (const agentType of [needle, 'Explore', 'general-purpose']) {
    test(`PF-28 (${level}) ${agentType} can Read and Grep the project`, () => {
      assert.equal(decide('Read', { file_path: path.join(root, 'src', 'index.js') }, { cwd: root, agentType }), null);
      assert.equal(decide('Grep', { pattern: 'x' }, { cwd: root, agentType }), null);
      assert.equal(decide('Grep', { pattern: 'x', path: root, glob: '*.js' }, { cwd: root, agentType }), null);
    });
  }
}
