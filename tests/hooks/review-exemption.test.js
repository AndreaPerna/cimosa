'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isReviewExempt } = require('../../hooks/scripts/lib/review-exemption');

const isExempt = (file, { oldMode = '100644', newMode = '100644', testPaths = ['tests/**', '**/*.spec.md'] } = {}) => isReviewExempt({ file, oldMode, newMode }, testPaths);

test('config files and documents are exempt, whatever their case', () => {
  const files = [
    '.cimosa/config.json', '.vscode/extensions.json', '.editorconfig', 'a/.prettierignore',
    'README.md', 'a b/città.MD', 'x.markdown', 'x.rst', 'x.adoc', 'x.pdf', 'x.docx', 'x.doc', 'x.odt', 'x.pptx', 'x.xlsx', 'src/notes.md',
    'docs/a.txt', 'packages/x/Doc/b/c.TXT', 'docs/a.png', 'docs/a.jpg', 'docs/a.jpeg', 'docs/a.gif', 'docs/a.webp',
    'LICENSE', 'license.txt', 'NOTICE', 'CHANGELOG', 'pkg/README', 'README.txt',
  ];
  for (const file of files) assert.equal(isExempt(file), true, file);
});

test('code, agent instructions, test files and dependency files are not exempt', () => {
  const files = [
    'src/a.js', 'package.json', '.gitignore', 'a.txt', 'a.png', 'docs.txt', 'docs/a.js', 'docs/conf.py', 'x.mdx', 'docs/x.html', 'docs/x.svg', 'x.ipynb', 'md', 'x.md/run.js', 'LICENSE.js',
    'CLAUDE.md', 'sub/claude.md', 'CLAUDE.local.md', 'AGENTS.md', 'GEMINI.md', 'x/SKILL.md', 'REVIEW.md', 'templates/REVIEW.md',
    '.claude/rules/a.md', '.github/a.md', '.cursor/a.md', '.windsurf/rules/a.md', 'skills/x/ref.md', 'a/Agents/b.md', 'commands/a.md', 'prompts/a.md', 'hooks/README', 'prompts/docs/a.txt',
    'tests/data/a.md', 'Tests/a.md', 'x/a.spec.md', 'requirements.txt', 'docs/requirements.txt', 'docs/requirements-dev.txt', 'docs/requirements/dev.txt', 'docs/constraints.txt', 'docs/CMakeLists.txt', 'docs/repo.md/',
  ];
  for (const file of files) assert.equal(isExempt(file), false, file);
});

test('only regular non-executable files are exempt; additions and deletions count as such', () => {
  for (const mode of ['100755', '120000', '160000']) {
    assert.equal(isExempt('a.md', { newMode: mode }), false, mode);
    assert.equal(isExempt('a.md', { oldMode: mode }), false, mode);
  }
  assert.equal(isExempt('a.md', { oldMode: '000000' }), true);
  assert.equal(isExempt('a.md', { newMode: '000000' }), true);
});
