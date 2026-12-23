'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parsePlan, renderPage, openerFor } = require('../../../skills/plan-workflow/preview');
const { parseMap, placeMap } = require('../../../skills/plan-workflow/map');

const fullPlan = `# Sign in with Google

Status: approved (2026-12-08)

Existing users can use \`Google\` too.

## Choices

- **D1 Link by password** (S1, S2): ask for it once. Instead: a second account.

## Dangers

- **R1 Account theft** (S2): linking by email alone opens accounts.
- **R2 No step**: it has no linked step.

## Acceptance criteria

- A new user signs in.
- An old user
  keeps one account.

## Work

Keys come first.

- [x] **S1 Identities table** (data): One row per sign-in.
  Adds \`identities\`.

  - unique pair
  - [ ] checked by hand
- [ ] **S2 Linking**: Asks for the password.
  \`\`\`md
  ## Not a heading
  - [ ] **S9 Not a step**: text
  \`\`\`

## Later

- [ ] Other providers
`;

test('a plan becomes steps, decisions, risks and the other sections', () => {
  assert.deepEqual(parsePlan(fullPlan), {
    title: 'Sign in with Google',
    goal: [{ text: 'Existing users can use `Google` too.' }],
    decisions: [{ id: 'D1', title: 'Link by password', steps: ['S1', 'S2'], text: 'ask for it once. Instead: a second account.', body: [] }],
    risks: [
      { id: 'R1', title: 'Account theft', steps: ['S2'], text: 'linking by email alone opens accounts.', body: [] },
      { id: 'R2', title: 'No step', steps: [], text: 'it has no linked step.', body: [] },
    ],
    steps: [
      { id: 'S1', title: 'Identities table', done: true, kind: 'data', text: 'One row per sign-in.', body: [{ text: 'Adds `identities`.' }, { items: ['unique pair', '[ ] checked by hand'] }] },
      { id: 'S2', title: 'Linking', done: false, kind: '', text: 'Asks for the password.', body: [{ code: '## Not a heading\n- [ ] **S9 Not a step**: text' }] },
    ],
    sections: [
      { title: 'Acceptance criteria', body: [{ items: ['A new user signs in.', 'An old user\nkeeps one account.'] }] },
      { title: 'Work', body: [{ text: 'Keys come first.' }] },
      { title: 'Later', body: [{ items: ['[ ] Other providers'] }] },
    ],
  });
});

test('Windows line endings and a byte order mark change nothing', () => {
  assert.deepEqual(parsePlan('﻿' + fullPlan.replace(/\n/g, '\r\n')), parsePlan(fullPlan));
});

const step = '- [ ] **S1 One** (ui): text';
for (const [name, lines, message] of [
  ['no steps', ['# Plan', '- **D1 One**: text'], /no steps/],
  ['a checkbox without a code among the steps', ['## Steps', step, '- [ ] Two: text'], /^line 3: .*step code/],
  ['a checkbox without a code before the first step', ['## Steps', '- [ ] Zero: text', step], /^line 2: .*step code/],
  ['an item without the colon', ['## Steps', step, '## Risks', '- **R1 One** text'], /^line 4: .*R1/],
  ['an indented step', ['## Steps', step, '- Phase', '  - [ ] **S2 Two**: text'], /^line 4: .*S2/],
  ['a repeated code', ['## Steps', step, step], /^line 3: S1 .*twice/],
  ['a link to a missing step', ['## Steps', step, '## Risks', '- **R1 One** (S1, S7): text'], /^line 4: R1 .*S7/],
  ['a code block that never closes', ['## Steps', step, '```', '- [ ] **S2 Two**: text'], /^line 3: .*code block/],
]) {
  test(`${name} stops with the line to fix`, () => {
    assert.throws(() => parsePlan(lines.join('\n')), (error) => message.test(error.message) || assert.fail(error.message));
  });
}

const embeddedPlan = (page) => JSON.parse(/<script type="application\/json" id="plan">(.*?)<\/script>/s.exec(page)[1]);

test('the page holds the whole plan', () => {
  const plan = parsePlan(fullPlan);
  assert.deepEqual(embeddedPlan(renderPage(plan)), plan);
});

test('text in a plan cannot close the data block or change the template', () => {
  const hostile = '</script><script>alert(1)</script> <!-- $& $1 $` __PLAN__';
  const plan = parsePlan(`# ${hostile}\n- [ ] **S1 ${hostile}** (ui): ${hostile}`);
  const page = renderPage(plan);
  assert.deepEqual(embeddedPlan(page), plan);
  assert.equal(page.includes('alert(1)</script>'), false);
  assert.equal(page.match(/<\/script>/g).length, renderPage(parsePlan(fullPlan)).match(/<\/script>/g).length);
});

test('the page shows plan text only as text and loads nothing', () => {
  const page = renderPage(parsePlan(fullPlan));
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(page);
  assert.equal(policy[1], "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
  assert.ok(policy.index < page.indexOf('<style'));
  assert.doesNotMatch(page, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\b|@import/);
  assert.doesNotMatch(page, /\b(src|href)\s*=|url\((?!#)/);
  assert.deepEqual(page.match(/https?:[^'"\s]*/g), ['http://www.w3.org/2000/svg']);
});

const skillDirectory = path.join(__dirname, '..', '..', '..', 'skills', 'plan-workflow');

test('the page opens with the system program, and only where there is a screen', () => {
  assert.equal(openerFor('win32', { SystemRoot: 'D:/Windows' }), path.join('D:/Windows', 'explorer.exe'));
  assert.equal(openerFor('darwin', {}), '/usr/bin/open');
  assert.equal(openerFor('linux', { DISPLAY: ':0' }), 'xdg-open');
  assert.equal(openerFor('linux', { WAYLAND_DISPLAY: 'wayland-0' }), 'xdg-open');
  assert.equal(openerFor('linux', {}), null);
  for (const platform of ['win32', 'darwin', 'linux']) assert.equal(openerFor(platform, { DISPLAY: ':0', SSH_CONNECTION: '1 2 3 4' }), null);
});

test('the plan format shown in the skill can be read by the script', () => {
  const skill = fs.readFileSync(path.join(skillDirectory, 'SKILL.md'), 'utf8');
  const example = /```markdown\r?\n(.*?)```/s.exec(skill)[1].replace(/^ {3}/gm, '');
  const plan = parsePlan(`${example}\n- [ ] **S2 Second** (ui): text`);
  assert.deepEqual([plan.decisions.length, plan.risks.length, plan.steps.length, plan.steps[0].body.length], [1, 1, 2, 1]);
});

const pageSource = fs.readFileSync(path.join(skillDirectory, 'preview.html'), 'utf8');

test('text and lines of the page can be read, light and dark', () => {
  const luminance = (hex) => [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((value) => (value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4))
    .reduce((total, value, i) => total + value * [.2126, .7152, .0722][i], 0);
  const contrast = (one, other) => {
    const [high, low] = [luminance(one), luminance(other)].sort((a, b) => b - a);
    return (high + .05) / (low + .05);
  };
  const themes = [...pageSource.matchAll(/:root \{(.*?)\}/gs)].map((match) => Object.fromEntries([...match[1].matchAll(/--(\w+): (#[0-9a-f]{6})\b/g)].map(([, name, hex]) => [name, hex])));
  assert.equal(themes.length, 2);
  for (const colors of themes) {
    for (const name of ['ink', 'soft', 'red', 'chg']) assert.ok(contrast(colors[name], colors.bg) >= 4.5, `text ${name} ${colors[name]} on ${colors.bg}`);
    for (const name of ['same', 'red']) assert.ok(contrast(colors[name], colors.bg) >= 3, `line ${name} ${colors[name]} on ${colors.bg}`);
  }
  // --rule is only for decorative dividers: fields and buttons keep a border that can be seen.
  assert.match(pageSource, /\ntextarea \{[^}]*border: 1px solid var\(--same\)/);
  assert.match(pageSource, /\n\.main \{[^}]*border: 1px solid var\(--ink\)/);
  assert.doesNotMatch(pageSource, /(?<!-(top|left): 1px solid )var\(--rule\)/);
});

const layout = {};
vm.runInNewContext(/\/\/ layout:start\n(.*?)\/\/ layout:end/s.exec(pageSource.replace(/\r\n/g, '\n'))[1], layout);

test('the rows use the free height, up to a limit, and stay in the middle of it', () => {
  const places = (heights, room) => {
    const { tops, height } = layout.rowPlaces(heights, room);
    return [...tops, height];
  };
  assert.deepEqual(places([50, 50], 0), [16, 110, 184]); // no room to share: compact
  assert.deepEqual(places([50, 50], 100), [32, 138, 212]); // too little: the smallest gap, and it scrolls
  assert.deepEqual(places([50, 50], 240), [32, 166, 240]); // the gap takes what is free
  assert.deepEqual(places([50, 50], 675), [231, 402, 476]); // the widest gap, the rest half above and half below
  assert.deepEqual(places([50], 500), [229, 303]);
});

const designLogic = {};
vm.runInNewContext(/\/\/ design:start\n(.*?)\/\/ design:end/s.exec(pageSource.replace(/\r\n/g, '\n'))[1], designLogic);

test('the page data holds the placed map, or the reason it is missing, or neither', async () => {
  const plan = parsePlan(fullPlan);
  assert.deepEqual(Object.keys(embeddedPlan(renderPage(plan))).filter((key) => key.startsWith('map')), []);
  const parsed = parseMap('## Map\n- **C1 One** (new; S1): a\n- **C2 Two** (same): b\n- C1 -> C2: reads', ['S1']);
  const map = await placeMap(parsed);
  assert.deepEqual(embeddedPlan(renderPage({ ...plan, map })).map, map);
  const mapError = 'design.md line 1: </script><b>bad</b>';
  assert.equal(embeddedPlan(renderPage({ ...plan, mapError })).mapError, mapError);
});

test('today has nothing new and shows the rest as unchanged', () => {
  const statuses = ['new', 'changed', 'removed', 'same'];
  assert.deepEqual(statuses.map((status) => designLogic.seenAs(status, 'today')), [null, 'same', 'same', 'same']);
  assert.deepEqual(statuses.map((status) => designLogic.seenAs(status, 'after')), statuses);
});

test('the neighbours of a component are the other ends of its links in that view', () => {
  const links = [{ from: 'C1', to: 'C2', status: 'same' }, { from: 'C3', to: 'C1', status: 'new' }, { from: 'C1', to: 'C4', status: 'removed' }, { from: 'C2', to: 'C3', status: 'same' }];
  const ids = (view) => Array.from(designLogic.around(links, 'C1', view).ids);
  assert.deepEqual(ids('after'), ['C1', 'C2', 'C3', 'C4']);
  assert.deepEqual(ids('today'), ['C1', 'C2', 'C4']);
  assert.equal(designLogic.around(links, 'C1', 'today').links.length, 2);
  assert.deepEqual(Array.from(designLogic.around(links, 'C9', 'after').ids), ['C9']);
});

test('today lights and keeps selected no new component', () => {
  const parts = [{ id: 'C1', status: 'new', steps: ['S1'] }, { id: 'C2', status: 'changed', steps: ['S1', 'S2'] }, { id: 'C3', status: 'same', steps: [] }];
  const touched = (view) => Array.from(designLogic.touchedBy(parts, ['S1'], view));
  assert.deepEqual([touched('today'), touched('after')], [['C2'], ['C1', 'C2']]);
  assert.deepEqual([designLogic.keptIn(parts[0], 'today'), designLogic.keptIn(parts[0], 'after'), designLogic.keptIn(parts[1], 'today'), designLogic.keptIn(undefined, 'today')], [null, 'C1', 'C2', null]);
});

test('the design keeps its titles at 13px or more, and is not blown up', () => {
  const area = { width: 400, height: 200 };
  assert.deepEqual([[200, 900], [360, 900], [480, 900], [900, 900], [900, 220], [900, Infinity]].map(([width, height]) => designLogic.fitScale(area, width, height)), [13 / 15, .9, 1.2, 1.25, 1.1, 1.25]);
});

test('the panel goes below the design only when the drawing does not fit beside it', () => {
  // At 1400 the drawing has 1400 - 1400/2.75 - 67 = 823.9 beside the panel: 950 wide fits at 13/15, 951 does not.
  assert.deepEqual([950, 951, 1480].map((width) => designLogic.stacks({ width }, 1400)), [false, true, true]);
  // The panel column is never under 310: at 800, 423 are left.
  assert.deepEqual([488, 489].map((width) => designLogic.stacks({ width }, 800)), [false, true]);
  // At 760 and less the page is one column already.
  assert.deepEqual([760, 761].map((page) => designLogic.stacks({ width: 5000 }, page)), [false, true]);
});

test('the line is sewn up to the first step to do, where the needle lies and the dots start', () => {
  const seam = (...done) => ({ ...layout.seam(done) });
  assert.deepEqual(seam(false, false, false), { sewn: -1, needle: 0, dots: 0 }); // only the short start is sewn
  assert.deepEqual(seam(true, true, false), { sewn: 1, needle: 2, dots: 2 });
  assert.deepEqual(seam(true, false, true), { sewn: 0, needle: 1, dots: 1 }); // a later step done: its stretch stays dotted
  assert.deepEqual(seam(true, true, true), { sewn: 2, needle: null, dots: null });
});

test('the page draws the design tab, and says before the plan is drawn that the map is missing', () => {
  const source = pageSource.replace(/\r\n/g, '\n');
  assert.match(source, /\nif \(plan\.map\) drawDesign\(\);\n/);
  assert.match(source, /\nif \(plan\.mapError\) byId\('stage'\)\.before\(.*'The design map is missing\. '\), plan\.mapError\)\);\ndrawPlan\(\);\n/);
});

test('the steps are shared among the rows, at most 5 each and none alone', () => {
  const context = layout;
  const rows = (count, width) => Array.from(context.rowSizes(count, width));
  assert.deepEqual([1, 5, 6, 7, 11, 12].map((count) => rows(count, 1200)), [[1], [5], [3, 3], [4, 3], [4, 4, 3], [4, 4, 4]]);
  for (let width = 300; width <= 1600; width += 20) {
    for (let count = 1; count <= 30; count += 1) {
      const sizes = rows(count, width);
      assert.equal(sizes.reduce((total, size) => total + size, 0), count);
      assert.ok(Math.max(...sizes) <= 5, `${count} steps at ${width}: ${sizes}`);
      // A drawing with room for one step only is a column.
      if (count > 5 && Math.max(...sizes) > 1) assert.ok(Math.min(...sizes) > 1, `${count} steps at ${width}: ${sizes}`);
    }
  }
});
