'use strict';
// post-edit in process: the formatter is a stub that records the command line it would run, so no process starts.
// The one real formatter run is in smoke/post-edit.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { run } = require('../../../hooks/scripts/post-edit');
const { makeTempDirectory, makeProject } = require('./fixtures');

const isWindows = process.platform === 'win32';

// results: the answer of the stub formatter; calls: the command lines it was asked to run.
function stubFormatter(result = { status: 0, output: '', timedOut: false }) {
  const calls = [];
  const execute = async (command, options) => {
    calls.push({ command, cwd: options.cwd });
    return result;
  };
  return { calls, execute };
}

const formatProject = (format) => makeProject({ level: 'full', commands: { format } });
const edit = (root, file) => ({ cwd: root, tool_name: 'Edit', tool_input: { file_path: file } });

function runEdit(root, file, { env = {}, formatter = stubFormatter() } = {}) {
  return run(edit(root, file), { cwd: root, env, projectRoot: root, execute: formatter.execute });
}

test('PE-01 post-edit runs nothing and prints nothing in lite and with absent config', async () => {
  const formatter = stubFormatter();
  const lite = makeProject({ level: 'lite', commands: { format: 'fmt {file}' } });
  const absent = makeTempDirectory();
  assert.equal(await runEdit(lite, path.join(lite, 'a.js'), { formatter }), null);
  assert.equal(await runEdit(absent, path.join(absent, 'a.js'), { formatter }), null);
  assert.deepEqual(formatter.calls, []);
});

test('PE-02 post-edit formats the edited file silently on success, in the project, passing its absolute path', async () => {
  const root = formatProject('fmt {file}');
  const formatter = stubFormatter();
  const target = path.join(root, 'dir with space', 'a.js');
  assert.equal(await runEdit(root, target, { formatter }), null);
  assert.deepEqual(formatter.calls, [{ command: `fmt "${isWindows ? target : target.replace(/[\\"$`]/g, '\\$&')}"`, cwd: root }]);
});

test('PE-03 a failing formatter gives block feedback with the formatter output', async () => {
  const root = formatProject('fmt {file}');
  const formatter = stubFormatter({ status: 1, output: 'first\nFORMAT-ERROR-MARKER', timedOut: false });
  const output = await runEdit(root, path.join(root, 'a.js'), { formatter });
  assert.equal(output.decision, 'block');
  assert.match(output.reason, /formatter failed/);
  assert.match(output.reason, /FORMAT-ERROR-MARKER/);
});

test('PE-04 a missing format command warns once per project', async () => {
  const root = makeProject({ level: 'full', commands: {} });
  const env = { CLAUDE_PLUGIN_DATA: makeTempDirectory() };
  const formatter = stubFormatter();
  const first = await runEdit(root, path.join(root, 'a.js'), { env, formatter });
  assert.equal(first.hookSpecificOutput.hookEventName, 'PostToolUse');
  assert.match(first.hookSpecificOutput.additionalContext, /commands\.format/);
  assert.equal(await runEdit(root, path.join(root, 'a.js'), { env, formatter }), null);
  assert.equal(await runEdit(root, path.join(root, 'a.js'), { formatter }), null, 'without a data directory the warning cannot be once, so it is not shown');
  assert.deepEqual(formatter.calls, []);
});

test('PE-05 sensitive files are never formatted', async () => {
  const root = formatProject('fmt {file}');
  const formatter = stubFormatter();
  for (const file of ['.env', 'keys/server.pem', 'id_rsa']) assert.equal(await runEdit(root, path.join(root, file), { formatter }), null, file);
  assert.deepEqual(formatter.calls, []);
});

// The file name becomes one literal argument: between double quotes, with the characters a POSIX shell expands there escaped.
const oddNames = ['a&b.js', 'a & b.js', 'a^b.js', 'a;b.js', '(group)', '[id].js', '$route.js', '$(touch x).js', '`x`.js', "it's.js", 'a!b.js'];
if (!isWindows) oddNames.push('a"b.js', 'a|b.js', 'a\\b.js', '%PATH%.js', 'a\nb.js');
const quoteLiteral = (target) => (isWindows ? target : target.replace(/[\\"$`]/g, '\\$&'));
const templates = [
  ['{file}', (file) => `"${file}"`],
  ['"{file}"', (file) => `"${file}"`],
  ['"prefix={file}"', (file) => `"prefix=${file}"`],
  ['prefix={file}', (file) => `prefix="${file}"`],
  ...(isWindows ? [] : [["'{file}'", (file) => `''"${file}"''`], ["'prefix={file}'", (file) => `'prefix='"${file}"''`]]),
];
for (const [template, expected] of templates) {
  test(`PE-06 any file name reaches the formatter as one literal argument with the template ${template}`, async () => {
    const root = formatProject(`fmt ${template}`);
    for (const name of oddNames) {
      const formatter = stubFormatter();
      const target = path.join(root, name);
      assert.equal(await runEdit(root, target, { formatter }), null, name);
      assert.deepEqual(formatter.calls.map((call) => call.command), [`fmt ${expected(quoteLiteral(target))}`], name);
    }
  });
}

test('PE-07 a file name that cmd would expand is not formatted and a notice says so', { skip: !isWindows }, async () => {
  const root = formatProject('fmt {file}');
  const formatter = stubFormatter();
  const output = await runEdit(root, path.join(root, '%USERNAME%.js'), { formatter });
  assert.match(output.hookSpecificOutput.additionalContext, /not formatted/);
  assert.deepEqual(formatter.calls, []);
});
