'use strict';
// The command line of skills/study/study.js: real spawns, the parsing and the page are in unit/study.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { makeTempDir } = require('../helpers');

const studyJs = path.join(__dirname, '..', '..', '..', 'skills', 'study', 'study.js');
const example = '# Study: Payment flow\n## Areas\n- **A1 API**: HTTP entry points.\n## Concepts\n- **C1 Checkout handler** (A1, ui): receives the cart.\n';

const makeProject = (text = example) => {
  const project = makeTempDir('cimosa-study-project-');
  fs.mkdirSync(path.join(project, 'docs'));
  fs.writeFileSync(path.join(project, 'docs', 'study.md'), text);
  return project;
};
const runCli = (project, ...args) => {
  const temporary = makeTempDir('cimosa-study-tmp-');
  const env = { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary };
  const result = spawnSync(process.execPath, [studyJs, ...args], { cwd: project, encoding: 'utf8', env });
  result.temporary = temporary;
  return result;
};

test('SY-20 the CLI writes the page, prints its path and puts the study path in the data', () => {
  const project = makeProject();
  const result = runCli(project, path.join('docs', 'study.md'), '--no-open');
  assert.equal(result.status, 0, result.stderr);
  const page = /^Study page: (.+)\r?\n$/.exec(result.stdout)[1];
  assert.match(path.basename(path.dirname(page)), /^cimosa-study-/);
  const html = fs.readFileSync(page, 'utf8');
  assert.match(html, /Payment flow/);
  assert.match(html, /"studyPath":"docs[\\/]+study\.md"/);
  assert.ok(page.startsWith(result.temporary), 'the page goes to the throwaway folder');
});

test('SY-21 the CLI prints the error and exits 1', () => {
  const project = makeProject('# Study: X\n## Areas\n- **A1 A** a.\n');
  const bad = runCli(project, path.join('docs', 'study.md'), '--no-open');
  const missing = runCli(project);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^Study page not made: line 3: A1 must look like/);
  assert.equal(bad.stdout, '');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /^Study page not made: give the path of study\.md/);
});
