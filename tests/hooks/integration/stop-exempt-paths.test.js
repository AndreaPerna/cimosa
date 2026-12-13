'use strict';
// The stop hook (in process, stub runner, real git) on 15 paths changed next to an exempt change; a file of its own because they run one after the other.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makeStopProject, makeScoper, NO_VERDICT } = require('../helpers');

// Every changed path that is not exempt, next to an exempt config change, needs verdicts: the stop blocks with NO_VERDICT.
const { scope } = makeScoper(makeStopProject());
const files = [
  'src/index.js', '.gitignore', '.gitattributes', 'package.json', '.mcp.json', '.claude/settings.json', '.vscode/settings.json', '.vscode/tasks.json', '.prettierrc', '.prettierrc.json',
  'sub/.cimosa/config.json', 'sub/.vscode/extensions.json', '.editorconfig.js', '.editorconfig/run.js', '.env',
];
test('EX-03 a change to any path that is not exempt, next to an exempt one, makes the stop ask for verdicts', async () => {
  for (const file of files) {
    const s = scope();
    fs.appendFileSync(path.join(s.root, '.cimosa', 'config.json'), ' ');
    s.write(file, '');
    const output = await s.stop();
    assert.equal(output?.decision, 'block', file);
    assert.match(output.reason, NO_VERDICT, file);
  }
});
