'use strict';
// The command line of skills/plan-workflow/preview.js: real spawns, the parsing and the page are in unit/plan-preview.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { makeTempDir } = require('../helpers');

const script = path.join(__dirname, '..', '..', '..', 'skills', 'plan-workflow', 'preview.js');
const plan = '# Sign in with Google\n\n## Risks\n\n- **R1 Account theft** (S1): text.\n\n## Steps\n\n- [ ] **S1 Identities table** (data): One row per sign-in.\n';

const embeddedPlan = (page) => JSON.parse(/<script type="application\/json" id="plan">(.*?)<\/script>/s.exec(page)[1]);

function makeProject(configContent) {
  const base = makeTempDir('cimosa-plan-');
  const planFolder = path.join(base, 'project', 'docs', 'plans', 'topic');
  const temporary = path.join(base, 'temporary');
  fs.mkdirSync(planFolder, { recursive: true });
  fs.mkdirSync(temporary);
  fs.writeFileSync(path.join(planFolder, 'plan.md'), plan);
  if (configContent !== undefined) {
    fs.mkdirSync(path.join(base, 'project', '.cimosa'));
    fs.writeFileSync(path.join(base, 'project', '.cimosa', 'config.json'), configContent);
  }
  return { project: path.join(base, 'project'), plan: path.join(planFolder, 'plan.md'), temporary };
}

function runPreview({ plan: planFile, temporary }, ...extra) {
  const env = { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary };
  return spawnSync(process.execPath, [script, planFile, '--no-open', ...extra], { encoding: 'utf8', env });
}

for (const [name, config] of [['no config', undefined], ['planPreview true', '{"planPreview":true}'], ['an invalid value', '{"planPreview":"no"}'], ['a broken config', '{']]) {
  test(`PP-07 with ${name} the page is made outside the project and one line is printed`, () => {
    const place = makeProject(config);
    const before = fs.readdirSync(place.project, { recursive: true });
    const result = runPreview(place);
    assert.equal(result.status, 0, result.stderr);
    const [, page] = /^Plan preview: (.+\.html)\n$/.exec(result.stdout);
    assert.ok(page.startsWith(fs.realpathSync.native(place.temporary)) || page.startsWith(place.temporary), page);
    assert.equal(embeddedPlan(fs.readFileSync(page, 'utf8')).title, 'Sign in with Google');
    assert.deepEqual(fs.readdirSync(place.project, { recursive: true }), before);
  });
}

test('PP-08 planPreview false makes no page', () => {
  const place = makeProject('{"planPreview":false}');
  const result = runPreview(place);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'Plan preview is off\n');
  assert.deepEqual(fs.readdirSync(place.temporary), []);
});

test('PP-09 a plan that cannot be read gives one clear line and no page', () => {
  const place = makeProject();
  fs.appendFileSync(place.plan, '\n- **R9 Broken** text\n');
  const result = runPreview(place);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^Plan preview not made: line \d+: R9 .*\n$/);
  assert.deepEqual(fs.readdirSync(place.temporary), []);
});

test('PP-10 previews older than a day are deleted, recent ones and other folders stay', () => {
  const place = makeProject();
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  for (const [name, time] of [['cimosa-plan-preview-old', twoDaysAgo], ['cimosa-plan-preview-new', new Date()], ['other-old', twoDaysAgo]]) {
    fs.mkdirSync(path.join(place.temporary, name));
    fs.writeFileSync(path.join(place.temporary, name, 'plan.html'), '');
    fs.utimesSync(path.join(place.temporary, name), time, time);
  }
  assert.equal(runPreview(place).status, 0);
  const left = fs.readdirSync(place.temporary);
  assert.equal(left.includes('cimosa-plan-preview-old'), false);
  assert.ok(left.includes('cimosa-plan-preview-new') && left.includes('other-old'));
  assert.equal(left.length, 3);
});
