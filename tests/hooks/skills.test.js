'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const skillsDirectory = path.join(__dirname, '..', '..', 'skills');
const readSkillFile = (...segments) => fs.readFileSync(path.join(skillsDirectory, ...segments), 'utf8');
const frontmatterOf = (text) => text.split('---')[1];
const runOutputFiles = new Set(['run-metadata.json', 'architecture.md', 'coverage-ledger.json', 'findings.json', 'REPORT.md', 'FINDINGS-DETAIL.md', 'NEEDS-VALIDATION.md']);

test('user-only skills disable model invocation', () => {
  for (const name of ['level', 'release', 'security-audit']) {
    assert.match(frontmatterOf(readSkillFile(name, 'SKILL.md')), /^disable-model-invocation: true$/m, name);
  }
});

test('vendored security-audit carries its license and a pinned upstream commit', () => {
  const license = readSkillFile('security-audit', 'LICENSE');
  assert.match(license, /MIT/);
  assert.match(license, /Cloudflare/);
  assert.match(readSkillFile('security-audit', 'UPSTREAM.md'), /[0-9a-f]{40}/);
});

test('release skill points to the security-audit skill', () => {
  assert.ok(readSkillFile('release', 'SKILL.md').includes('security-audit/SKILL.md'));
});

test('every file referenced by security-audit/SKILL.md exists in its folder', () => {
  const text = readSkillFile('security-audit', 'SKILL.md');
  const linked = [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]);
  const named = [...text.matchAll(/`([A-Za-z0-9_-]+(?:\.[a-z]+)*\.(?:md|json|cjs))`/g)].map((match) => match[1]);
  const references = [...linked, ...named].filter((reference) => !/^[a-z]+:/.test(reference) && !reference.includes('..') && !runOutputFiles.has(reference));
  assert.ok(references.length > 0);
  for (const reference of references) {
    assert.ok(fs.existsSync(path.join(skillsDirectory, 'security-audit', reference)), reference);
  }
});
