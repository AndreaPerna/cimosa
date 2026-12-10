'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const pluginRoot = path.join(__dirname, '..', '..');
const hooksJson = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'hooks', 'hooks.json'), 'utf8'));
const registered = Object.entries(hooksJson.hooks).flatMap(([event, groups]) =>
  groups.map((group) => ({ event, matcher: group.matcher, ...group.hooks[0] })));

test('hooks.json registers the expected events, matchers and timeouts in exec form', () => {
  const summary = registered.map(({ event, matcher, args, timeout }) =>
    [event, matcher ?? null, path.basename(args[0]), timeout]);
  const judgeMatcher = '^cimosa:(anti-cheat-judge|reviewer-(correctness|tests))$';
  assert.deepEqual(summary, [
    ['SessionStart', 'startup|resume|clear|compact|fork', 'session-start.js', 10],
    ['UserPromptSubmit', null, 'turn-start.js', 30],
    ['PreToolUse', 'Bash|PowerShell|Monitor', 'pre-bash.js', 10],
    ['PreToolUse', 'Read|Edit|Write|MultiEdit|NotebookEdit|Grep|Glob', 'pre-file.js', 10],
    ['PreToolUse', 'Agent', 'pre-agent.js', 10],
    ['PostToolUse', 'Edit|Write|MultiEdit', 'post-edit.js', 60],
    ['PostToolUse', 'SubagentHandback', 'post-handback.js', 10],
    ['SubagentStart', judgeMatcher, 'subagent-start.js', 30],
    ['SubagentStop', judgeMatcher, 'subagent-stop.js', 30],
    ['Stop', null, 'stop.js', 86400],
  ]);
  for (const hook of registered) {
    assert.equal(hook.type, 'command');
    assert.equal(hook.command, 'node');
    assert.match(hook.args[0], /^\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/scripts\/[a-z-]+\.js$/);
  }
});

test('the plugin adds no MCP server', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(pluginRoot, '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.equal(manifest.mcpServers, undefined);
  assert.ok(!fs.existsSync(path.join(pluginRoot, '.mcp.json')));
});

test('only the PreToolUse security hooks block the action when they fail', () => {
  for (const { event, args, onFailure } of registered) {
    assert.equal(onFailure, event === 'PreToolUse' ? 'block' : undefined, args[0]);
  }
});

const sampleInputs = ['', 'not json', '{}', '{"cwd":"C:\\\\x","tool_name":"Bash","tool_input":{"command":"rm -rf /"}}'];

const implementedHooks = ['session-start.js', 'pre-bash.js', 'pre-file.js', 'pre-agent.js'];
const noOpHooks = registered.filter((hook) => !implementedHooks.some((name) => hook.args[0].endsWith(name)));
for (const hook of noOpHooks) {
  const scriptPath = hook.args[0].replace('${CLAUDE_PLUGIN_ROOT}', pluginRoot);
  test(`${path.basename(scriptPath)} is a silent no-op that exits 0`, () => {
    for (const input of sampleInputs) {
      const result = spawnSync('node', [scriptPath], { input, encoding: 'utf8' });
      assert.equal(result.status, 0);
      assert.equal(result.stdout, '');
      assert.equal(result.stderr, '');
    }
  });
}
