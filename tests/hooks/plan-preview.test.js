'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePlan } = require('../../skills/plan-workflow/preview');

const fullPlan = `# Sign in with Google

Status: approved (2026-12-08)

Existing users can use \`Google\` too.

## Scelte

- **D1 Link by password** (S1, S2): ask for it once. Instead: a second account.

## Rischi

- **R1 Account theft** (S2): linking by email alone opens accounts.
- **R2 No step**: it has no linked step.

## Acceptance criteria

- A new user signs in.
- An old user
  keeps one account.

## Passi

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
      { id: 'S1', title: 'Identities table', kind: 'data', text: 'One row per sign-in.', body: [{ text: 'Adds `identities`.' }, { items: ['unique pair', '[ ] checked by hand'] }] },
      { id: 'S2', title: 'Linking', kind: '', text: 'Asks for the password.', body: [{ code: '## Not a heading\n- [ ] **S9 Not a step**: text' }] },
    ],
    sections: [
      { title: 'Acceptance criteria', body: [{ items: ['A new user signs in.', 'An old user\nkeeps one account.'] }] },
      { title: 'Passi', body: [{ text: 'Keys come first.' }] },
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
