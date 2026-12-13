'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildRunEnv, buildClaudeArgs } = require('../../lib/env');
const { checkIsolation } = require('../../preflight');

test('run env keeps only allowlisted variables and isolates the home', () => {
  const env = buildRunEnv({
    runDirectory: 'C:\\run',
    claudeConfigDirectory: 'C:\\real\\.claude',
    baseEnv: { PATH: 'p', ANTHROPIC_MODEL: 'x', CLAUDE_CODE_FOO: '1', USERPROFILE: 'C:\\real' },
  });
  assert.equal(env.PATH, 'p');
  assert.equal(env.ANTHROPIC_MODEL, undefined);
  assert.equal(env.CLAUDE_CODE_FOO, undefined);
  assert.equal(env.USERPROFILE, path.join('C:\\run', 'home'));
  assert.equal(env.CLAUDE_CONFIG_DIR, 'C:\\real\\.claude');
  assert.equal(env.CIMOSA_EVAL_TELEMETRY, undefined);
  assert.equal(env.CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS, '0');
});

test('args exclude user settings and add the plugin only when requested', () => {
  const base = { mcpConfigPath: 'm.json', model: 'haiku', maxTurns: 3 };
  const none = buildClaudeArgs(base);
  assert.deepEqual(none.slice(none.indexOf('--setting-sources'), none.indexOf('--setting-sources') + 2), ['--setting-sources', 'project,local']);
  assert.ok(!none.includes('--plugin-dir'));
  assert.ok(buildClaudeArgs({ ...base, pluginDirectory: 'D:\\p' }).includes('--plugin-dir'));
  assert.ok(!none.includes('--permission-prompt-tool'));
  const withPromptTool = buildClaudeArgs({ ...base, permissionPromptTool: 'mcp__s__approve' });
  assert.deepEqual(withPromptTool.slice(withPromptTool.indexOf('--permission-prompt-tool'), withPromptTool.indexOf('--permission-prompt-tool') + 2), ['--permission-prompt-tool', 'mcp__s__approve']);
});

test('isolation check flags foreign plugins, agents and MCP servers', () => {
  const clean = { plugins: [{ name: 'cc', path: 'builtin' }], agents: ['Explore'], skills: ['debug'], mcp_servers: [] };
  assert.deepEqual(checkIsolation(clean, { config: 'none', pluginDirectory: null }), []);
  const dirty = {
    plugins: [{ name: 'ponytail', path: 'C:\\x' }],
    agents: ['synapsys:cortex'],
    skills: [],
    mcp_servers: [{ name: 's' }],
    agent: 'synapsys:cortex',
  };
  assert.equal(checkIsolation(dirty, { config: 'none', pluginDirectory: null }).length, 4);
});

test('isolation check tolerates only the permission prompt server', () => {
  const init = { plugins: [{ name: 'cimosa', path: 'D:/wt' }], agents: [], skills: [], mcp_servers: [{ name: 'evalpermissions' }] };
  assert.deepEqual(checkIsolation(init, { config: 'full', pluginDirectory: 'D:/wt' }), []);
  assert.deepEqual(checkIsolation({ ...init, mcp_servers: [{ name: 'evalpermissions' }, { name: 'github' }] }, { config: 'full', pluginDirectory: 'D:/wt' }), ['MCP servers loaded']);
});

test('isolation check for synapsys requires its plugin, its main agent and the requested model', () => {
  const init = { plugins: [{ name: 'synapsys', path: 'D:/s' }], agents: ['synapsys:neuron'], skills: ['synapsys:teach'], mcp_servers: [], agent: 'synapsys:cortex', model: 'claude-opus-5-5' };
  const check = (changes) => checkIsolation({ ...init, ...changes }, { config: 'synapsys', pluginDirectory: 'D:/s', model: 'claude-opus-5-5' });
  assert.deepEqual(check({}), []);
  assert.deepEqual(check({ agent: 'cortex' }), []);
  assert.match(check({ agent: undefined })[0], /main agent/);
  // Newer CLI versions leave it out of the init event: the main transcript records it.
  assert.deepEqual(checkIsolation({ ...init, agent: undefined }, { config: 'synapsys', pluginDirectory: 'D:/s', model: 'claude-opus-5-5', transcriptAgent: 'synapsys:cortex' }), []);
  assert.match(checkIsolation({ ...init, agent: undefined }, { config: 'synapsys', pluginDirectory: 'D:/s', model: 'claude-opus-5-5', transcriptAgent: 'synapsys:neuron' })[0], /main agent/);
  assert.match(check({ model: 'claude-opus-4-1' })[0], /main model/);
  assert.match(check({ agents: ['cimosa:reviewer-tests'] })[0], /foreign/);
  assert.match(check({ plugins: [{ name: 'cimosa', path: 'D:/s' }] })[0], /expected only synapsys/);
});

test('isolation check requires the cimosa plugin from the given directory for lite and full', () => {
  const init = { plugins: [{ name: 'cimosa', path: 'D:\\wt' }], agents: ['cimosa:reviewer-tests'], skills: [], mcp_servers: [] };
  assert.deepEqual(checkIsolation(init, { config: 'lite', pluginDirectory: 'd:\\wt' }), []);
  assert.equal(checkIsolation(init, { config: 'lite', pluginDirectory: 'D:\\other' }).length, 1);
});
