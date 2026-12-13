'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { run } = require('../../../hooks/scripts/post-edit');
const { makeTempDir, makeProject, makeEnv, runScript, assertNoDecision, SILENT_INPUTS } = require('../helpers');

const failing = makeProject({ config: { level: 'full', commands: { format: 'node -e "console.error(\'STDERR-MARKER\'); process.exit(1)" {file}' } } });
const env = makeEnv();
const edit = (root, file = path.join(root, 'a.js')) => ({ cwd: root, tool_name: 'Edit', tool_input: { file_path: file } });

test('post-edit reports a failing formatter as a block on stdout, exit 0', () => {
  const result = runScript('post-edit', edit(failing), { cwd: failing, env });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  const output = JSON.parse(result.stdout);
  assert.equal(output.decision, 'block');
  assert.match(output.reason, /^The formatter failed/);
  assert.match(output.reason, /STDERR-MARKER/, 'the real runner captures the formatter stderr into the message');
});

// The formatter writes the argument it got to a file: the real shell must hand over the path as one literal argument.
test('PE-02 post-edit formats the edited file silently on success, passing its absolute path', () => {
  const log = path.join(makeTempDir(), 'argument.txt');
  const script = path.join(makeTempDir(), 'formatter.js');
  fs.writeFileSync(script, "require('node:fs').writeFileSync(process.argv[2], process.argv[3]);");
  const root = makeProject({ config: { level: 'full', commands: { format: `node "${script}" "${log}" {file}` } } });
  const target = path.join(root, 'dir with space', 'a&b.js');
  assert.deepEqual(runScript('post-edit', edit(root, target), { cwd: root, env }), { status: 0, stdout: '', stderr: '' });
  assert.equal(fs.readFileSync(log, 'utf8'), target);
});

// PE-06: the real formatter through the real shell (post-edit run in process, default runner) gets exactly one literal argument, and nothing in the name is executed.
// Names and templates are those of the old test; the unit test checks the command text, this one what the shell makes of it.
const isWindows = process.platform === 'win32';
const oddNames = ['a&b.js', 'a & b.js', 'a^b.js', 'a;b.js', '(group)', '[id].js', '$route.js', '$(touch x).js', '`x`.js', "it's.js", 'a!b.js'];
if (!isWindows) oddNames.push('a"b.js', 'a|b.js', 'a\\b.js', '%PATH%.js', 'a\nb.js');
const templates = ['{file}', '"{file}"', '"prefix={file}"', 'prefix={file}', ...(isWindows ? [] : ["'{file}'", "'prefix={file}'"])];
for (const template of templates) {
  test(`PE-06 the real shell hands any file name to the real formatter as one literal argument with the template ${template}`, async () => {
    const script = path.join(makeTempDir(), 'formatter.js');
    fs.writeFileSync(script, "require('node:fs').writeFileSync(process.argv[2], JSON.stringify(process.argv.slice(3)));");
    const logs = makeTempDir();
    const root = makeProject({ config: { level: 'full', commands: { format: `node "${script}" "${path.join(logs, 'arguments.json')}" ${template}` } } });
    for (const name of oddNames) {
      const target = path.join(root, name);
      fs.rmSync(path.join(logs, 'arguments.json'), { force: true });
      assert.equal(await run(edit(root, target), { cwd: root, env: {}, projectRoot: root }), null, name);
      const expected = `${template.includes('prefix=') ? 'prefix=' : ''}${target}`;
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(logs, 'arguments.json'), 'utf8')), [expected], name);
      assert.deepEqual(fs.readdirSync(root).filter((entry) => entry !== '.cimosa'), [], `${name}: nothing was executed or created`);
    }
  });
}

test('post-edit is silent with exit 0 on unreadable input', () => {
  for (const input of SILENT_INPUTS) assertNoDecision(runScript('post-edit', input, { cwd: failing, env }), JSON.stringify(input));
});

// The same input as the failing formatter case would block: silence here comes from the swallowed crash.
test('post-edit swallows a crash of its body: exit 0 and no block where a normal run blocks', async () => {
  const crash = { ...edit(failing), cwd: 42 };
  await assert.rejects(run(crash, { cwd: failing, env }));
  assertNoDecision(runScript('post-edit', crash, { cwd: failing, env }), 'crash');
});
