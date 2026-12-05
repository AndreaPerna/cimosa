'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const scriptPath = path.join(__dirname, '..', '..', 'hooks', 'scripts', 'pre-mcp.js');

function makeProject(config) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'string-mcp-'));
  if (config !== undefined) {
    fs.mkdirSync(path.join(root, '.string'));
    fs.writeFileSync(path.join(root, '.string', 'config.json'), typeof config === 'string' ? config : JSON.stringify(config));
  }
  return root;
}

function runMcp(toolName, toolInput, cwd) {
  const input = JSON.stringify({ cwd, tool_name: toolName, tool_input: toolInput });
  const result = spawnSync('node', [scriptPath], { input, encoding: 'utf8' });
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
const github = (name) => `mcp__plugin_string_github__${name}`;
const attribution = 'fix\n\nCo-Authored-By: Claude <noreply@anthropic.com>';

const denied = [
  [github('delete_file'), {}],
  [github('delete_branch'), {}],
  [github('delete_repository'), {}],
  [github('force_push'), {}],
  [github('update_ref_force'), {}],
  [github('update_ref'), { force: true }],
  [github('update_ref'), { options: { nested: [{ force: true }] } }],
  [github('create_or_update_file'), { message: attribution }],
  [github('push_files'), { message: 'Generated with Claude Code' }],
  [github('push_files'), { commit: { message: attribution } }],
];

const silent = [
  [github('create_pull_request'), { title: 'x', body: 'y' }],
  [github('merge_pull_request'), { pullNumber: 1 }],
  [github('push_files'), { message: 'fix parser', force: false }],
  [github('create_or_update_file'), { message: 'add file' }],
  ['mcp__plugin_string_context7__resolve-library-id', {}],
  ['mcp__plugin_string_playwright__browser_navigate', { url: 'http://localhost:3000' }],
];

for (const [level, root] of Object.entries(projects)) {
  for (const [toolName, toolInput] of denied) {
    test(`${level}: denies ${toolName} ${JSON.stringify(toolInput).slice(0, 40)}`, () => {
      assert.equal(runMcp(toolName, toolInput, root).permissionDecision, 'deny');
    });
  }
  for (const [toolName, toolInput] of silent) {
    test(`${level}: no output for ${toolName}`, () => {
      assert.equal(runMcp(toolName, toolInput, root), null);
    });
  }
}

test('full: asks for a tool of a server outside the allowlist', () => {
  assert.equal(runMcp('mcp__other__do_thing', {}, projects.full).permissionDecision, 'ask');
  assert.equal(runMcp('mcp__claude_ai_Gmail__send_message', {}, projects.full).permissionDecision, 'ask');
});

for (const level of ['absent', 'invalid', 'lite']) {
  test(`${level}: no ask for a tool of a server outside the allowlist`, () => {
    assert.equal(runMcp('mcp__other__do_thing', {}, projects[level]), null);
  });
}

test('malformed input produces no output', () => {
  const result = spawnSync('node', [scriptPath], { input: 'not json', encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
});

test('.mcp.json declares the three servers and no secrets', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', '..', '.mcp.json'), 'utf8');
  assert.deepEqual(Object.keys(JSON.parse(text).mcpServers), ['github', 'context7', 'playwright']);
  assert.doesNotMatch(text, /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_/);
  assert.match(text, /\$\{GITHUB_PERSONAL_ACCESS_TOKEN/);
});
