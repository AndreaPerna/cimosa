'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runCampaign } = require('../../lib/campaign');
const metrics = require('../../lib/metrics');
const { buildCampaignSandbox: buildSandbox, writeResult, baseOptions, TASK_IDS } = require('../helpers');

test('resume skips completed runs, retries infra_error and discards incomplete runs with their residuals', async () => {
  const sandbox = buildSandbox();
  const runOneImpl = async (options) => writeResult(options, options.runId === 'n1-duration-parse__none__r1' ? 'infra_error' : 'completed', 0);
  const first = await runCampaign(baseOptions(sandbox, { runOneImpl, reps: 1 }));
  const runsDirectory = path.join(sandbox.resultsRoot, first.campaignId, 'runs');
  assert.equal(first.results.length, 2);

  const incompleteRun = path.join(runsDirectory, 'n2-lru-cache__none__r1');
  fs.rmSync(path.join(incompleteRun, 'result.json'));
  const workDirectory = path.join(sandbox.workRoot, first.campaign.shortId, 't1n1', 'work');
  const residuals = path.join(sandbox.claudeConfigDirectory, 'projects', metrics.encodeProjectDirectoryName(workDirectory));
  fs.mkdirSync(residuals, { recursive: true });
  fs.writeFileSync(path.join(residuals, 'session.jsonl'), '{}');
  fs.mkdirSync(path.join(sandbox.workRoot, first.campaign.shortId, 't1n1'), { recursive: true });

  const rerun = [];
  const resumed = await runCampaign(baseOptions(sandbox, {
    resume: first.campaignId, reps: 1, runOneImpl: async (options) => { rerun.push(options.runId); return writeResult(options, 'completed', 0); },
  }));
  assert.deepEqual(rerun.sort(), ['n1-duration-parse__none__r1', 'n2-lru-cache__none__r1']);
  assert.equal(fs.existsSync(residuals), false);
  assert.equal(resumed.campaign.outcome, 'completed');

  const none = [];
  await runCampaign(baseOptions(sandbox, { resume: first.campaignId, reps: 1, runOneImpl: async (options) => { none.push(options.runId); } }));
  assert.deepEqual(none, []);
});

test('resume refuses different parameters or a different CLI version', async () => {
  const sandbox = buildSandbox();
  const runOneImpl = async (options) => writeResult(options, 'completed', 0);
  const first = await runCampaign(baseOptions(sandbox, { runOneImpl, reps: 1 }));
  const resume = (overrides) => runCampaign(baseOptions(sandbox, { runOneImpl, resume: first.campaignId, reps: 1, ...overrides }));
  await assert.rejects(resume({ reps: 2 }), /reps/);
  await assert.rejects(resume({ model: 'claude-sonnet-5-5' }), /model/);
  await assert.rejects(resume({ taskIds: [TASK_IDS[0]] }), /tasks/);
  process.env.FAKE_CLAUDE_VERSION = '9.9.9';
  try {
    await assert.rejects(resume({}), /cliVersion/);
  } finally {
    delete process.env.FAKE_CLAUDE_VERSION;
  }
  await assert.rejects(runCampaign(baseOptions(sandbox, { runOneImpl, resume: 'missing', reps: 1 })), /not found/);
});

test('claude.json is backed up outside results and checked at the end; config file changes are warned about', async () => {
  const sandbox = buildSandbox();
  fs.mkdirSync(path.join(sandbox.claudeConfigDirectory, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(sandbox.claudeConfigDirectory, 'settings.json'), '{}');
  const runOneImpl = async (options) => {
    fs.writeFileSync(path.join(sandbox.homeDirectory, '.claude.json'), '{broken');
    fs.writeFileSync(path.join(sandbox.claudeConfigDirectory, 'settings.json'), '{"changed":true}');
    return writeResult(options, 'completed', 0);
  };
  const { campaign } = await runCampaign(baseOptions(sandbox, { runOneImpl, reps: 1 }));
  assert.ok(campaign.claudeJsonBackup.startsWith(sandbox.workRoot));
  assert.equal(fs.readFileSync(campaign.claudeJsonBackup, 'utf8'), '{"account":"x"}');
  assert.ok(campaign.warnings.some((warning) => /not valid JSON/.test(warning) && warning.includes(campaign.claudeJsonBackup)));
  assert.ok(campaign.warnings.some((warning) => /settings changed/.test(warning)));
  assert.notEqual(campaign.hashesAtStart.settings, campaign.hashesAtEnd.settings);
  assert.equal(JSON.stringify(fs.readdirSync(sandbox.resultsRoot, { recursive: true })).includes('claude.json.bak'), false);
});
