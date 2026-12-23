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

function runScript({ plan: planFile, temporary, copy = script }, ...options) {
  const env = { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary };
  return spawnSync(process.execPath, [copy, planFile, ...options], { encoding: 'utf8', env });
}

const runPreview = (place, ...extra) => runScript(place, '--no-open', ...extra);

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

const goodMap = '# Design\n\n## Map\n\n- **C1 Page** (same): shows.\n- **C2 Store** (new; S1): keeps.\n- C1 -> C2: </script>\n';
const badMap = '# Design\n\n## Map\n\n- **C1 Page** (new; S9): shows.\n';
const badMapReason = 'design.md line 5: C1 refers to S9, which is not a step';
const skip = '--skip-broken-map';

function makeDesign(design) {
  const place = makeProject();
  const file = path.join(path.dirname(place.plan), 'design.md');
  if (design === null) fs.mkdirSync(file);
  else if (design !== undefined) fs.writeFileSync(file, design);
  return place;
}

function pageData(result) {
  assert.equal(result.status, 0, result.stderr);
  return embeddedPlan(fs.readFileSync(/^Plan preview: (.+\.html)\n$/.exec(result.stdout)[1], 'utf8'));
}

for (const [name, design] of [['no design.md', undefined], ['an empty design.md', ''], ['a design.md without a map', '# Design\n\ntext\n']]) {
  test(`PP-11 with ${name} the page data is that of the plan alone`, () => {
    for (const options of [[], [skip]]) {
      assert.deepEqual(Object.keys(pageData(runPreview(makeDesign(design), ...options))), ['title', 'goal', 'decisions', 'risks', 'steps', 'sections']);
    }
  });
}

test('PP-12 a map is placed and added to the page data', () => {
  for (const options of [[], [skip]]) {
    const data = pageData(runPreview(makeDesign(goodMap), ...options));
    assert.equal(data.mapError, undefined);
    assert.deepEqual(data.map.components.map(({ id, x, y }) => [id, typeof x, typeof y]), [['C1', 'number', 'number'], ['C2', 'number', 'number']]);
    assert.equal(data.map.links[0].label, '</script>');
    assert.match(data.map.links[0].d, /^M/);
    assert.ok(data.map.area.width > 0 && data.map.area.height > 0);
  }
});

for (const [name, design, reason] of [['a broken map', badMap, new RegExp(`^${badMapReason}$`)], ['a design.md that cannot be read', null, /^design\.md: .+/]]) {
  test(`PP-13 ${name} gives one clear line and no page`, () => {
    const place = makeDesign(design);
    const result = runPreview(place);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^Plan preview not made: [^\n]+\n$/);
    assert.match(result.stderr.slice('Plan preview not made: '.length, -1), reason);
    assert.deepEqual(fs.readdirSync(place.temporary), []);
  });

  test(`PP-14 with ${skip} ${name} gives the plan and the reason, in any order`, () => {
    for (const options of [['--no-open', skip], [skip, '--no-open']]) {
      const data = pageData(runScript(makeDesign(design), ...options));
      assert.equal(data.map, undefined);
      assert.match(data.mapError, reason);
      assert.equal(data.title, 'Sign in with Google');
    }
  });
}

test('PP-15 a bad plan stops the page with or without the option, and a preview that is off reads no map', () => {
  const broken = makeDesign(badMap);
  fs.appendFileSync(broken.plan, '\n- **R9 Broken** text\n');
  const result = runPreview(broken, skip);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^Plan preview not made: line \d+: R9 .*\n$/);
  assert.deepEqual(fs.readdirSync(broken.temporary), []);

  const off = makeProject('{"planPreview":false}');
  fs.writeFileSync(path.join(path.dirname(off.plan), 'design.md'), badMap);
  assert.equal(runPreview(off).stdout, 'Plan preview is off\n');
});

test('PP-16 a failed placement is an error of design.md, which --skip-broken-map covers', () => {
  const place = makeDesign(goodMap);
  // A copy of the script whose dagre cannot be loaded.
  const root = makeTempDir('cimosa-plan-copy-');
  const source = path.join(__dirname, '..', '..', '..');
  for (const folder of ['skills/plan-workflow', 'hooks/scripts/lib']) fs.cpSync(path.join(source, folder), path.join(root, folder), { recursive: true });
  fs.writeFileSync(path.join(root, 'skills', 'plan-workflow', 'vendor', 'dagre.mjs'), "throw new Error('no placement');\n");
  place.copy = path.join(root, 'skills', 'plan-workflow', 'preview.js');

  const stopped = runPreview(place);
  assert.equal(stopped.status, 1);
  assert.equal(stopped.stderr, 'Plan preview not made: design.md: no placement\n');
  assert.equal(pageData(runPreview(place, skip)).mapError, 'design.md: no placement');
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
