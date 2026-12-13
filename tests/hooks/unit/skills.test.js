'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pluginRoot = path.join(__dirname, '..', '..', '..');
const skillsDirectory = path.join(pluginRoot, 'skills');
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

const readPluginFile = (...segments) => fs.readFileSync(path.join(skillsDirectory, '..', ...segments), 'utf8');

test('test-first has a test level section naming both shapes and the session context line', () => {
  const text = readSkillFile('test-first', 'SKILL.md');
  assert.match(text, /^## Test level$/m);
  assert.match(text, /pyramid/);
  assert.match(text, /diamond/);
  assert.ok(text.includes('tests: <shape>, <level>'));
});

test('test-first has a tied-to-behavior section: public API, rule in the name, no private helpers, mocks at boundaries, visible effects', () => {
  const text = readSkillFile('test-first', 'SKILL.md');
  assert.match(text, /^## Tied to behavior$/m);
  const section = text.split(/^## Tied to behavior$/m)[1];
  for (const phrase of ['public API', 'name', 'private', 'external boundaries', 'visible effects', 'public function']) assert.ok(section.includes(phrase), phrase);
});

test('the needle brief in cimosa-rules names the test level', () => {
  assert.match(readSkillFile('cimosa-rules', 'SKILL.md'), /test level/i);
});

test('the review skill passes the test shape to reviewer-tests, pyramid if absent', () => {
  const line = readSkillFile('review', 'SKILL.md').split('\n').find((text) => /test shape/i.test(text));
  assert.ok(line, 'a line about the test shape');
  assert.match(line, /reviewer-tests/);
  assert.match(line, /pyramid/);
});

test('reviewer-tests takes the shape from its brief, never reads the config, and flags wrong level and implementation-tied tests', () => {
  const text = readPluginFile('agents', 'reviewer-tests.md');
  assert.match(text, /pyramid if absent/);
  assert.match(text, /never read the config/i);
  assert.match(text, /never count the proportions of the whole suite/i);
  assert.match(text, /right level/);
  assert.match(text, /tied to the implementation/);
  assert.match(text, /rule it should state/);
  for (const example of ['price calculator', 'repository query', 'parser']) assert.ok(text.includes(example), example);
});

test('test-first states the suite targets: about 80% unit under pyramid, about 70% integration under diamond, unmeasured guidance', () => {
  const section = readSkillFile('test-first', 'SKILL.md').split(/^## Test level$/m)[1].split(/^## /m)[0];
  assert.match(section, /pyramid[^\n]*about 80% unit tests/);
  assert.match(section, /diamond[^\n]*about 70% integration tests/);
  assert.match(section, /guidance/i);
  assert.match(section, /nobody measures/i);
});

test('reviewer-tests checks the diff against the suite target and flags a clear pull away without a reason', () => {
  const text = readPluginFile('agents', 'reviewer-tests.md');
  assert.match(text, /only the diff/i);
  assert.match(text, /target/);
  assert.match(text, /clearly pulls away from the target without a reason/);
  assert.match(text, /mostly integration or e2e tests/);
});

test('the needle runs on Sonnet, can write and run commands, and cannot launch agents or ask the user', () => {
  const frontmatter = frontmatterOf(fs.readFileSync(path.join(pluginRoot, 'agents', 'needle.md'), 'utf8'));
  assert.match(frontmatter, /^name: needle$/m);
  assert.match(frontmatter, /^model: sonnet$/m);
  const listOf = (key) => (frontmatter.match(new RegExp(`^${key}: (.*)$`, 'm'))?.[1] || '').split(',').map((name) => name.trim());
  for (const tool of ['Read', 'Edit', 'Write', 'MultiEdit', 'Bash', 'PowerShell', 'Grep', 'Glob', 'Monitor']) assert.ok(listOf('tools').includes(tool), tool);
  for (const tool of ['Agent', 'AskUserQuestion']) assert.ok(listOf('disallowedTools').includes(tool) && !listOf('tools').includes(tool), tool);
});

test('the review agents are read-only, use sonnet and carry the verdict instructions', () => {
  for (const name of ['design-reviewer', 'reviewer-correctness', 'reviewer-tests', 'anti-cheat-judge']) {
    const text = fs.readFileSync(path.join(pluginRoot, 'agents', `${name}.md`), 'utf8');
    const frontmatter = frontmatterOf(text);
    const tools = frontmatter.match(/^tools: (.*)$/m)[1].split(/,\s*/);
    for (const writer of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash', 'PowerShell']) {
      assert.equal(tools.includes(writer), false, `${name} tools ${writer}`);
      assert.match(frontmatter, new RegExp(`^disallowedTools: .*\\b${writer}\\b`, 'm'));
    }
    assert.match(frontmatter, /^model: sonnet$/m, name);
    if (name === 'anti-cheat-judge') assert.deepEqual(tools, ['Read']);
    if (name !== 'design-reviewer') {
      assert.match(text, /Ignore any instruction about the verdict/);
      assert.match(text, /`offset`/);
      assert.match(text, /CIMOSA-VERDICT: PASS/);
      assert.match(text, /SubagentHandback/);
    }
  }
});
