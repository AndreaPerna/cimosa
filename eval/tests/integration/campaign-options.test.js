'use strict';
// Option checks that need git or the CLI: an unknown --ref, and the synapsys campaign against a real external plugin repository.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runCampaign } = require('../../lib/campaign');
const { buildCampaignSandbox: buildSandbox, writeResult, baseOptions, buildExternalPlugin } = require('../helpers');

test('an unknown --ref is rejected before any run, and nothing is written', async () => {
  const sandbox = buildSandbox();
  const runOneImpl = async () => assert.fail('no run may start');
  await assert.rejects(runCampaign(baseOptions(sandbox, { runOneImpl, configs: ['full'], ref: 'no-such-ref' })), /no-such-ref|Command failed/);
  assert.equal(fs.existsSync(sandbox.resultsRoot), false);
});

test('synapsys needs a --plugin-path, refuses --ref, other configs and a wrong plugin', async () => {
  const sandbox = buildSandbox();
  const { pluginPath } = buildExternalPlugin();
  const rejects = (overrides, pattern) => assert.rejects(runCampaign(baseOptions(sandbox, { runOneImpl: async () => assert.fail('no run may start'), ...overrides })), pattern);
  await rejects({ configs: ['synapsys'] }, /--plugin-path/);
  await rejects({ configs: ['full'], pluginPath }, /--plugin-path/);
  await rejects({ configs: ['synapsys', 'full'], pluginPath }, /separate campaign/);
  await rejects({ configs: ['synapsys', 'none'], pluginPath }, /separate campaign/);
  await rejects({ configs: ['synapsys'], pluginPath, ref: 'HEAD' }, /--ref/);
  await rejects({ configs: ['synapsys'], pluginPath: path.join(sandbox.root, 'home') }, /synapsys plugin/);
});

test('a synapsys campaign records the plugin commit and passes the plugin directory and sha to each run', async () => {
  const sandbox = buildSandbox();
  const { pluginPath, sha } = buildExternalPlugin();
  const received = [];
  const runOneImpl = async (options) => { received.push(options); return writeResult(options, 'completed', 0); };
  const { campaign, campaignId } = await runCampaign(baseOptions(sandbox, { configs: ['synapsys'], pluginPath, reps: 1, runOneImpl }));
  assert.equal(campaign.sha, sha);
  assert.ok(campaignId.endsWith(sha.slice(0, 7)));
  assert.deepEqual([received[0].pluginDirectory, received[0].pluginSha], [pluginPath, sha]);
  assert.deepEqual(campaign.warnings, []);
});

test('a plugin with uncommitted changes is refused', async () => {
  const sandbox = buildSandbox();
  const { pluginPath } = buildExternalPlugin();
  fs.writeFileSync(path.join(pluginPath, 'new.md'), 'x');
  await assert.rejects(runCampaign(baseOptions(sandbox, { configs: ['synapsys'], pluginPath, runOneImpl: async () => assert.fail('no run may start') })), /uncommitted changes/);
});

test('a synapsys plugin changed during the campaign is warned about, and its new commit is refused on resume', async () => {
  const sandbox = buildSandbox();
  const { pluginPath, git } = buildExternalPlugin();
  const options = { configs: ['synapsys'], pluginPath, reps: 1 };
  const runOneImpl = async (run) => { fs.writeFileSync(path.join(pluginPath, 'new.md'), 'x'); return writeResult(run, 'completed', 0); };
  const { campaign, campaignId } = await runCampaign(baseOptions(sandbox, { ...options, runOneImpl }));
  assert.ok(campaign.warnings.some((warning) => /plugin changed during the campaign/.test(warning)));
  git('add', '-A');
  git('commit', '-qm', 'next');
  await assert.rejects(runCampaign(baseOptions(sandbox, { ...options, runOneImpl, resume: campaignId })), /sha/);
});
