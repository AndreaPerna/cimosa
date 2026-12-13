'use strict';
// session-start against real git: the starting point it records and the warnings about git and the data directory.
// The text of the context is in unit/session-start.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { run } = require('../../../hooks/scripts/session-start');
const { git, makeTempDir, makeProject } = require('../helpers');

const homeDirectory = makeTempDir();
const startSession = (root, env) => run({ source: 'startup' }, { cwd: root, env: { HOME: homeDirectory, USERPROFILE: homeDirectory, ...env } }).hookSpecificOutput.additionalContext;

test('SS-16 first start sets baseSha to HEAD and a later start keeps it', () => {
  const root = makeProject({ repo: true, config: { level: 'full' } });
  const env = { CLAUDE_PLUGIN_DATA: makeTempDir() };
  const stateDir = state.resolveStateDir(state.getProjectRoot(root), env).dir;
  const initialHead = state.getHeadSha(root);
  startSession(root, env);
  assert.equal(state.readBaseSha(stateDir), initialHead);

  git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--allow-empty', '-q', '-m', 'second');
  startSession(root, env);
  assert.equal(state.readBaseSha(stateDir), initialHead);
});

test('SS-17 first start in a repository without commits sets baseSha to the empty tree', () => {
  const root = makeProject({ repo: true, config: { level: 'full' } });
  git(root, 'update-ref', '-d', 'HEAD');
  const env = { CLAUDE_PLUGIN_DATA: makeTempDir() };
  startSession(root, env);
  assert.equal(state.readBaseSha(state.resolveStateDir(state.getProjectRoot(root), env).dir), state.EMPTY_TREE_SHA);
});

test('SS-18 full level warns about missing plugin data and non-git projects, lite stays quiet', () => {
  const fullRepository = makeProject({ repo: true, config: { level: 'full' } });
  assert.match(startSession(fullRepository, { CLAUDE_PLUGIN_DATA: undefined }), /CLAUDE_PLUGIN_DATA is not set/);

  const plainFull = makeProject({ config: { level: 'full' } });
  assert.match(startSession(plainFull, { CLAUDE_PLUGIN_DATA: makeTempDir() }), /not a git repository/);

  assert.doesNotMatch(startSession(makeTempDir(), { CLAUDE_PLUGIN_DATA: undefined }), /CLAUDE_PLUGIN_DATA|git repository/);
});
