'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runCampaign } = require('../../lib/campaign');
const { buildCampaignSandbox, baseOptions } = require('../helpers');

test('a real run through the fake CLI produces a result and uses short work paths', async () => {
  const sandbox = buildCampaignSandbox();
  const { campaign, results } = await runCampaign(baseOptions(sandbox, { taskIds: ['t0-example'], reps: 1 }));
  assert.equal(results[0].outcome.status, 'completed');
  assert.equal(results[0].env.cliVersion, '2.1.336');
  assert.deepEqual(fs.readdirSync(path.join(sandbox.workRoot, campaign.shortId)).sort(), ['claude.json.bak', 't0n1']);
  assert.equal(campaign.warnings.length, 0);
});
