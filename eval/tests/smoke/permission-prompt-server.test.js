'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const pluginDirectory = path.join(__dirname, '..', '..', '..');
const serverPath = path.join(__dirname, '..', '..', 'lib', 'permission-prompt-server.js');

function buildProject(config) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-prompt-test-'));
  execFileSync('git', ['init', '-q'], { cwd: directory });
  fs.mkdirSync(path.join(directory, '.cimosa'));
  fs.writeFileSync(path.join(directory, '.cimosa', 'config.json'), JSON.stringify(config));
  return directory;
}

test('the stdio server speaks the MCP handshake and answers a prompt', () => {
  const project = buildProject({ level: 'full', commands: {}, testPaths: ['tests/**', '**/*.test.js'] });
  const messages = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'approve', arguments: { tool_name: 'Edit', input: { file_path: 'tests/x.test.js' } } } },
    { jsonrpc: '2.0', id: 4, method: 'nope' },
  ];
  const run = spawnSync(process.execPath, [serverPath, pluginDirectory, project], { input: `${messages.map(JSON.stringify).join('\n')}\n`, encoding: 'utf8' });
  const responses = run.stdout.trim().split('\n').map(JSON.parse);
  assert.deepEqual(responses.map((response) => response.id), [1, 2, 3, 4]);
  assert.equal(responses[0].result.protocolVersion, '2025-06-18');
  assert.equal(responses[1].result.tools[0].name, 'approve');
  assert.equal(JSON.parse(responses[2].result.content[0].text).behavior, 'allow');
  assert.equal(responses[3].error.code, -32601);
});
