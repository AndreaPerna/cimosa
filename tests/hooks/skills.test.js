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
  for (const name of ['level', 'plan-preview', 'release', 'security-audit', 'study']) {
    assert.match(frontmatterOf(readSkillFile(name, 'SKILL.md')), /^disable-model-invocation: true$/m, name);
  }
});

test('vendored security-audit carries its license and a pinned upstream commit', () => {
  const license = readSkillFile('security-audit', 'LICENSE');
  assert.match(license, /MIT/);
  assert.match(license, /Cloudflare/);
  assert.match(readSkillFile('security-audit', 'UPSTREAM.md'), /[0-9a-f]{40}/);
});

test('release skill publishes only the configured steps and only after a confirmation', () => {
  const text = readSkillFile('release', 'SKILL.md');
  const publishStep = text.split('\n').find((line) => line.includes('Publish, only if'));
  assert.match(publishStep, /release\.publish/);
  assert.match(publishStep, /AskUserQuestion/);
});

test('every release key of this project config is in the schema', () => {
  const root = path.join(skillsDirectory, '..');
  const readJson = (...segments) => JSON.parse(fs.readFileSync(path.join(root, ...segments), 'utf8'));
  const allowed = Object.keys(readJson('schema', 'config.schema.json').properties.release.properties);
  for (const key of Object.keys(readJson('.cimosa', 'config.json').release)) assert.ok(allowed.includes(key), key);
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

test('the needle runs on Sonnet, can write and run commands, and cannot launch agents or ask the user', () => {
  const frontmatter = frontmatterOf(fs.readFileSync(path.join(__dirname, '..', '..', 'agents', 'needle.md'), 'utf8'));
  assert.match(frontmatter, /^name: needle$/m);
  assert.match(frontmatter, /^model: sonnet$/m);
  const listOf = (key) => (frontmatter.match(new RegExp(`^${key}: (.*)$`, 'm'))?.[1] || '').split(',').map((name) => name.trim());
  for (const tool of ['Read', 'Edit', 'Write', 'MultiEdit', 'Bash', 'PowerShell', 'Grep', 'Glob', 'Monitor']) assert.ok(listOf('tools').includes(tool), tool);
  for (const tool of ['Agent', 'AskUserQuestion']) assert.ok(listOf('disallowedTools').includes(tool) && !listOf('tools').includes(tool), tool);
});
