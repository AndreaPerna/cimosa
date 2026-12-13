'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parsePlan, renderPage, openerFor } = require('../../../skills/plan-workflow/preview');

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
  const kinds = plan.steps[0].kind.split('|');
  const drawings = /const drawings = \{(.*?)\n\};/s.exec(renderPage(plan))[1];
  assert.deepEqual([...drawings.matchAll(/^ {2}(\w+): \(\) =>/gm)].map((match) => match[1]).sort(), kinds.sort());
});
