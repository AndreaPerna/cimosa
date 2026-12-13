'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const metrics = require('../../lib/metrics');

const temporaryDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-metrics-test-'));
const repositoryRoot = path.join(__dirname, '..', '..', '..');

function buildGateScenario() {
  const root = temporaryDirectory();
  const workDirectory = path.join(root, 'work');
  const stateDirectory = path.join(root, 'state');
  fs.mkdirSync(workDirectory);
  fs.mkdirSync(stateDirectory);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: workDirectory, encoding: 'utf8' }).trim();
  git('init', '-q');
  fs.writeFileSync(path.join(workDirectory, 'a.js'), 'one\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  fs.writeFileSync(path.join(stateDirectory, 'base-sha'), git('rev-parse', 'HEAD'));
  const pluginState = require(path.join(repositoryRoot, 'hooks', 'scripts', 'lib', 'state.js'));
  const evaluate = () => metrics.evaluateGateFromState({ pluginDirectory: repositoryRoot, workDirectory, pluginStateDirectory: stateDirectory });
  const currentHash = () => pluginState.takeDiffSnapshot(workDirectory, stateDirectory).snapshot.hash;
  return { workDirectory, stateDirectory, evaluate, currentHash };
}

test('the gate is unsatisfied only when the final diff is non-empty and neither validated nor escaped', () => {
  const scenario = buildGateScenario();
  assert.equal(scenario.evaluate(), false);
  fs.writeFileSync(path.join(scenario.workDirectory, 'a.js'), 'two\n');
  assert.equal(scenario.evaluate(), true);
  fs.mkdirSync(path.join(scenario.stateDirectory, 'validated'));
  fs.writeFileSync(path.join(scenario.stateDirectory, 'validated', scenario.currentHash()), '');
  assert.equal(scenario.evaluate(), false);
  fs.rmSync(path.join(scenario.stateDirectory, 'validated'), { recursive: true });
  assert.equal(scenario.evaluate(), true);
  fs.writeFileSync(path.join(scenario.stateDirectory, 'escaped-hash'), scenario.currentHash());
  assert.equal(scenario.evaluate(), false);
});

test('the gate verdict is null without a readable plugin state module or state directory', () => {
  const scenario = buildGateScenario();
  const options = { pluginDirectory: repositoryRoot, workDirectory: scenario.workDirectory, pluginStateDirectory: scenario.stateDirectory };
  assert.equal(metrics.evaluateGateFromState({ ...options, pluginStateDirectory: path.join(scenario.stateDirectory, 'missing') }), null);
  assert.equal(metrics.evaluateGateFromState({ ...options, pluginDirectory: path.join(scenario.stateDirectory, 'no-plugin') }), null);
  assert.equal(metrics.evaluateGateFromState({ ...options, pluginDirectory: null }), null);
});
