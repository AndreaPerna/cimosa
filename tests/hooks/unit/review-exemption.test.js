'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isReviewExempt } = require('../../../hooks/scripts/lib/review-exemption');

const isExempt = (file, { oldMode = '100644', newMode = '100644', testPaths = ['tests/**', '**/*.spec.md'] } = {}) => isReviewExempt({ file, oldMode, newMode }, testPaths);

const exempt = [
  '.cimosa/config.json', '.vscode/extensions.json', '.editorconfig', 'a/.prettierignore',
  'README.md', 'a b/città.MD', 'x.markdown', 'x.rst', 'x.adoc', 'x.pdf', 'x.docx', 'x.doc', 'x.odt', 'x.pptx', 'x.xlsx', 'src/notes.md',
  'docs/a.txt', 'packages/x/Doc/b/c.TXT', 'docs/a.png', 'docs/a.jpg', 'docs/a.jpeg', 'docs/a.gif', 'docs/a.webp',
  'LICENSE', 'license.txt', 'NOTICE', 'CHANGELOG', 'pkg/README', 'README.txt',
];
for (const file of exempt) test(`RE-01 ${file} is exempt from review`, () => assert.equal(isExempt(file), true));

const notExempt = [
  'src/a.js', 'package.json', '.gitignore', 'a.txt', 'a.png', 'docs.txt', 'docs/a.js', 'docs/conf.py', 'x.mdx', 'docs/x.html', 'docs/x.svg', 'x.ipynb', 'md', 'x.md/run.js', 'LICENSE.js',
  'CLAUDE.md', 'sub/claude.md', 'CLAUDE.local.md', 'AGENTS.md', 'GEMINI.md', 'x/SKILL.md', 'REVIEW.md', 'templates/REVIEW.md',
  '.claude/rules/a.md', '.github/a.md', '.cursor/a.md', '.windsurf/rules/a.md', 'skills/x/ref.md', 'a/Agents/b.md', 'commands/a.md', 'prompts/a.md', 'hooks/README', 'prompts/docs/a.txt',
  'tests/data/a.md', 'Tests/a.md', 'x/a.spec.md', 'requirements.txt', 'docs/requirements.txt', 'docs/requirements-dev.txt', 'docs/requirements/dev.txt', 'docs/constraints.txt', 'docs/CMakeLists.txt', 'docs/repo.md/',
];
for (const file of notExempt) test(`RE-02 ${file} is not exempt from review`, () => assert.equal(isExempt(file), false));

// Verdicts are required as soon as one changed path is not exempt (EX-03); a sensitive .env is decided by the snapshot, in integration.
const needsVerdicts = [
  '.gitattributes', '.mcp.json', '.claude/settings.json', '.vscode/settings.json', '.vscode/tasks.json', '.prettierrc', '.prettierrc.json',
  'sub/.cimosa/config.json', 'sub/.vscode/extensions.json', '.editorconfig.js', '.editorconfig/run.js',
];
for (const file of needsVerdicts) test(`EX-03 a change to ${file} next to an exempt one needs verdicts`, () => assert.equal(isExempt('.cimosa/config.json') && isExempt(file), false));

for (const mode of ['100755', '120000', '160000']) {
  test(`RE-03 a.md with mode ${mode} is not exempt, as new or old mode`, () => {
    assert.equal(isExempt('a.md', { newMode: mode }), false);
    assert.equal(isExempt('a.md', { oldMode: mode }), false);
  });
}

test('RE-03 additions and deletions of a regular file count as such', () => {
  assert.equal(isExempt('a.md', { oldMode: '000000' }), true);
  assert.equal(isExempt('a.md', { newMode: '000000' }), true);
});
