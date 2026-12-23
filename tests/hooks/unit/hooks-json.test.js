'use strict';
// hooks/hooks.json and the plugin manifest: what is registered, for which agents, and what a failure does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pluginRoot = path.join(__dirname, '..', '..', '..');
const hooksJson = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'hooks', 'hooks.json'), 'utf8'));
const registered = Object.entries(hooksJson.hooks).flatMap(([event, groups]) =>
  groups.map((group) => ({ event, matcher: group.matcher, ...group.hooks[0] })));

test('HJ-01 hooks.json limits the subagent hooks to the three cimosa agents and not to other plugins', () => {
  for (const event of ['SubagentStart', 'SubagentStop']) {
    const matcher = new RegExp(hooksJson.hooks[event][0].matcher);
    for (const agentType of ['cimosa:anti-cheat-judge', 'cimosa:reviewer-correctness', 'cimosa:reviewer-tests']) assert.ok(matcher.test(agentType), agentType);
    for (const agentType of ['cimosa:design-reviewer', 'other:reviewer-tests', 'reviewer-tests', 'cimosa:reviewer-tests-extra', 'general-purpose']) {
      assert.equal(matcher.test(agentType), false, agentType);
    }
  }
});

test('HJ-02 hooks.json registers the expected events, matchers and timeouts in exec form', () => {
  const summary = registered.map(({ event, matcher, args, timeout }) =>
    [event, matcher ?? null, path.basename(args[0]), timeout]);
  const judgeMatcher = '^cimosa:(anti-cheat-judge|reviewer-(correctness|tests))$';
  assert.deepEqual(summary, [
    ['SessionStart', 'startup|resume|clear|compact|fork', 'session-start.js', 10],
    ['PreCompact', null, 'pre-compact.js', 10],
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

test('HJ-03 the plugin adds no MCP server', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(pluginRoot, '.claude-plugin', 'plugin.json'), 'utf8'));
  assert.equal(manifest.mcpServers, undefined);
  assert.ok(!fs.existsSync(path.join(pluginRoot, '.mcp.json')));
});

test('HJ-04 only the PreToolUse security hooks block the action when they fail', () => {
  for (const { event, args, onFailure } of registered) {
    assert.equal(onFailure, event === 'PreToolUse' ? 'block' : undefined, args[0]);
  }
});
