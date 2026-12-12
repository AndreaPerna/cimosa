'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadConfig, COMMAND_NAMES } = require('../../../hooks/scripts/lib/config');

function makeProject(configContent) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-config-'));
  if (configContent !== undefined) {
    fs.mkdirSync(path.join(root, '.cimosa'));
    fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), configContent);
  }
  return root;
}

const fullCommands = { format: 'f {file}', lint: 'l', typecheck: 't', test: 'x', architecture: 'a' };

test('absent config gives lite without warnings', () => {
  const config = loadConfig(makeProject());
  assert.equal(config.level, 'lite');
  assert.deepEqual(config.warnings, []);
});

test('valid full config is returned as written', () => {
  const config = loadConfig(makeProject(JSON.stringify({ level: 'full', commands: fullCommands, testPaths: ['tests/**'] })));
  assert.equal(config.level, 'full');
  assert.deepEqual(config.commands, fullCommands);
  assert.deepEqual(config.testPaths, ['tests/**']);
  assert.deepEqual(config.warnings, []);
});

test('invalid level (strict) warns and falls back to lite', () => {
  const config = loadConfig(makeProject(JSON.stringify({ level: 'strict', commands: fullCommands, testPaths: [] })));
  assert.equal(config.level, 'lite');
  assert.equal(config.warnings.length, 1);
  assert.match(config.warnings[0], /strict/);
});

test('missing command warns and disables only that rule', () => {
  const { lint, ...withoutLint } = fullCommands;
  const config = loadConfig(makeProject(JSON.stringify({ level: 'full', commands: withoutLint, testPaths: [] })));
  assert.equal(config.commands.lint, undefined);
  assert.equal(config.commands.test, 'x');
  assert.deepEqual(config.warnings.filter((w) => /commands\.lint/.test(w)).length, 1);
  assert.equal(config.warnings.length, 1);
});

test('empty command strings count as missing', () => {
  const emptyCommands = Object.fromEntries(COMMAND_NAMES.map((name) => [name, '']));
  const config = loadConfig(makeProject(JSON.stringify({ level: 'full', commands: emptyCommands, testPaths: [] })));
  assert.deepEqual(config.commands, {});
  assert.equal(config.warnings.length, COMMAND_NAMES.length);
});

test('invalid testPaths warns about its effect on the review', () => {
  const config = loadConfig(makeProject(JSON.stringify({ level: 'full', commands: fullCommands, testPaths: 'x' })));
  assert.deepEqual(config.testPaths, []);
  assert.equal(config.warnings.length, 1);
  assert.match(config.warnings[0], /testPaths.*review/);
});

test('release key is ignored without warnings', () => {
  const release = { checks: ['npm run e2e'], steps: ['bump version'] };
  const config = loadConfig(makeProject(JSON.stringify({ level: 'full', commands: fullCommands, testPaths: ['tests/**'], release })));
  assert.equal(config.level, 'full');
  assert.deepEqual(config.warnings, []);
});

test('malformed JSON warns and falls back to lite', () => {
  const config = loadConfig(makeProject('{ nope'));
  assert.equal(config.level, 'lite');
  assert.equal(config.warnings.length, 1);
});

test('shipped template parses and is lite', () => {
  const template = path.join(__dirname, '..', '..', '..', 'skills', 'level', 'config.template.json');
  const parsed = JSON.parse(fs.readFileSync(template, 'utf8'));
  assert.equal(parsed.level, 'lite');
  assert.equal(parsed.testShape, 'pyramid');
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'schema', 'config.schema.json'), 'utf8'));
  assert.deepEqual(schema.properties.level.enum, ['lite', 'full']);
});

test('the plan preview is on unless planPreview is false', () => {
  const load = (planPreview) => loadConfig(makeProject(JSON.stringify({ level: 'full', commands: fullCommands, testPaths: [], planPreview })));
  assert.equal(loadConfig(makeProject()).planPreview, true);
  assert.equal(loadConfig(makeProject('{')).planPreview, true);
  for (const [value, expected] of [[undefined, true], [true, true], [false, false]]) {
    assert.equal(load(value).planPreview, expected);
    assert.deepEqual(load(value).warnings, []);
  }
  assert.equal(load('no').planPreview, true);
  assert.match(load('no').warnings.join(), /planPreview "no" is invalid/);
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'schema', 'config.schema.json'), 'utf8'));
  assert.deepEqual(schema.properties.planPreview, { type: 'boolean' });
});

test('the test shape is pyramid unless testShape is diamond', () => {
  const load = (testShape) => loadConfig(makeProject(JSON.stringify({ level: 'full', commands: fullCommands, testPaths: [], testShape })));
  assert.equal(loadConfig(makeProject()).testShape, 'pyramid');
  assert.equal(load(undefined).testShape, 'pyramid');
  assert.deepEqual(load(undefined).warnings, []);
  for (const shape of ['pyramid', 'diamond']) {
    assert.equal(load(shape).testShape, shape);
    assert.deepEqual(load(shape).warnings, []);
  }
  assert.equal(load('cube').testShape, 'pyramid');
  assert.match(load('cube').warnings.join(), /testShape "cube" is invalid.*pyramid.*diamond/);
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'schema', 'config.schema.json'), 'utf8'));
  assert.deepEqual(schema.properties.testShape.enum, ['pyramid', 'diamond']);
});
