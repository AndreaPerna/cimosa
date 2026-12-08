'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const scriptPath = path.join(__dirname, '..', '..', 'hooks', 'scripts', 'post-edit.js');
const makeTempDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-edit-'));
const logFile = path.join(makeTempDirectory(), 'format.log');
const formatterScript = path.join(makeTempDirectory(), 'formatter.js');
fs.writeFileSync(formatterScript, [
  "const fs = require('node:fs');",
  "fs.appendFileSync(process.argv[2], process.argv[3] + '\\n');",
  "if (process.argv[4] === 'fail') { console.error('FORMAT-ERROR-MARKER'); process.exit(1); }",
].join('\n'));

function makeProject(config) {
  const root = makeTempDirectory();
  fs.mkdirSync(path.join(root, '.cimosa'));
  fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), JSON.stringify(config));
  return root;
}

const formatCommand = (mode = 'ok') => `node "${formatterScript}" "${logFile}" {file} ${mode}`;

function runPostEdit(root, filePath, dataDir) {
  const env = { ...process.env };
  delete env.CLAUDE_PLUGIN_DATA;
  if (dataDir) env.CLAUDE_PLUGIN_DATA = dataDir;
  const payload = { cwd: root, tool_name: 'Edit', tool_input: { file_path: filePath } };
  const result = spawnSync('node', [scriptPath], { input: JSON.stringify(payload), encoding: 'utf8', env });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  return result.stdout ? JSON.parse(result.stdout) : null;
}

const readLog = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '');

test('post-edit runs nothing and prints nothing in lite and with absent config', () => {
  const lite = makeProject({ level: 'lite', commands: { format: formatCommand() } });
  const absent = makeTempDirectory();
  fs.rmSync(logFile, { force: true });
  assert.equal(runPostEdit(lite, path.join(lite, 'a.js')), null);
  assert.equal(runPostEdit(absent, path.join(absent, 'a.js')), null);
  assert.equal(readLog(), '');
});

test('post-edit formats the edited file silently on success', () => {
  const root = makeProject({ level: 'full', commands: { format: formatCommand() } });
  fs.rmSync(logFile, { force: true });
  const target = path.join(root, 'dir with space', 'a.js');
  assert.equal(runPostEdit(root, target), null);
  assert.equal(readLog().trim(), target);
});

test('post-edit returns feedback with the formatter output when the formatter fails', () => {
  const root = makeProject({ level: 'full', commands: { format: formatCommand('fail') } });
  const output = runPostEdit(root, path.join(root, 'a.js'));
  assert.equal(output.decision, 'block');
  assert.match(output.reason, /formatter failed/);
  assert.match(output.reason, /FORMAT-ERROR-MARKER/);
});

test('post-edit warns once when the format command is missing and never formats sensitive files', () => {
  const root = makeProject({ level: 'full', commands: {} });
  const dataDir = makeTempDirectory();
  const first = runPostEdit(root, path.join(root, 'a.js'), dataDir);
  assert.equal(first.hookSpecificOutput.hookEventName, 'PostToolUse');
  assert.match(first.hookSpecificOutput.additionalContext, /commands\.format/);
  assert.equal(runPostEdit(root, path.join(root, 'a.js'), dataDir), null);
  assert.equal(runPostEdit(root, path.join(root, 'a.js')), null);

  const withFormat = makeProject({ level: 'full', commands: { format: formatCommand() } });
  fs.rmSync(logFile, { force: true });
  assert.equal(runPostEdit(withFormat, path.join(withFormat, '.env')), null);
  assert.equal(readLog(), '');
});

const oddNames = ['a&b.js', 'a & b.js', 'a^b.js', 'a;b.js', '(group)', '[id].js', '$route.js', '$(touch x).js', '`x`.js', "it's.js", 'a!b.js'];
if (process.platform !== 'win32') oddNames.push('a"b.js', 'a|b.js', 'a\\b.js', '%PATH%.js', 'a\nb.js');

test('post-edit passes any file name to the formatter as one literal argument', () => {
  const templates = ['{file}', '"{file}"', '"prefix={file}"', 'prefix={file}'];
  if (process.platform !== 'win32') templates.push("'{file}'", "'prefix={file}'");
  for (const template of templates) {
    const root = makeProject({ level: 'full', commands: { format: formatCommand().replace('{file}', template) } });
    for (const name of oddNames) {
      fs.rmSync(logFile, { force: true });
      const target = path.join(root, name);
      assert.equal(runPostEdit(root, target), null, `${template} ${name}`);
      assert.equal(readLog(), `${template.includes('prefix=') ? 'prefix=' : ''}${target}\n`, `${template} ${name}`);
    }
  }
});

test('post-edit does not format a file whose name cmd would expand', { skip: process.platform !== 'win32' }, () => {
  const root = makeProject({ level: 'full', commands: { format: formatCommand() } });
  fs.rmSync(logFile, { force: true });
  const output = runPostEdit(root, path.join(root, '%USERNAME%.js'));
  assert.match(output.hookSpecificOutput.additionalContext, /not formatted/);
  assert.equal(readLog(), '');
});
