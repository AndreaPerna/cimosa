'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseStudy } = require('../../skills/study/study');

const example = `# Study: Payment flow
Scope: codebase src/payments
Path: C1, C3, C2

Free overview paragraph.

## Areas
- **A1 API**: HTTP entry points.
- **A2 Core**: domain logic.

## Concepts
- **C1 Checkout handler** (A1, ui): receives the cart and starts payment.
  Indented details.
  Files: src/api/checkout.ts:12, src/api/cart.ts:1-30
- **C2 Ledger** (A2, data): stores every movement.
  Sources: https://example.org/ledger
- **C3 Charge** (A2, logic): charges the card.

## Links
- **L1** C1 -> C3: calls.
- **L2** C3 -> C2: writes to: a -> b.

## Notes
Extra text.
`;

test('the valid example parses to the expected object', () => {
  assert.deepEqual(parseStudy(example), {
    title: 'Payment flow',
    scope: 'codebase src/payments',
    overview: [{ text: 'Free overview paragraph.' }],
    areas: [
      { id: 'A1', title: 'API', text: 'HTTP entry points.' },
      { id: 'A2', title: 'Core', text: 'domain logic.' },
    ],
    concepts: [
      { id: 'C1', title: 'Checkout handler', area: 'A1', kind: 'ui', text: 'receives the cart and starts payment.', files: ['src/api/checkout.ts:12', 'src/api/cart.ts:1-30'], sources: [], details: [{ text: 'Indented details.' }] },
      { id: 'C2', title: 'Ledger', area: 'A2', kind: 'data', text: 'stores every movement.', files: [], sources: ['https://example.org/ledger'], details: [] },
      { id: 'C3', title: 'Charge', area: 'A2', kind: 'logic', text: 'charges the card.', files: [], sources: [], details: [] },
    ],
    links: [
      { id: 'L1', from: 'C1', to: 'C3', label: 'calls.' },
      { id: 'L2', from: 'C3', to: 'C2', label: 'writes to: a -> b.' },
    ],
    path: ['C1', 'C3', 'C2'],
    sections: [{ title: 'Notes', body: [{ text: 'Extra text.' }] }],
  });
});

test('Path is optional and zero links is valid', () => {
  const study = parseStudy('# Study: X\n## Areas\n- **A1 A**: a.\n## Concepts\n- **C1 C** (A1, docs): c.');
  assert.deepEqual(study.path, []);
  assert.deepEqual(study.links, []);
});

const many = (count, make) => Array.from({ length: count }, (_, i) => make(i + 1)).join('\n');
const base = (areas, concepts, links = '', head = '') => `# Study: X\n${head}## Areas\n${areas}\n## Concepts\n${concepts}\n## Links\n${links}\n`;
const A1 = '- **A1 A**: a.';
const C1 = '- **C1 C** (A1, ui): c.';

const errors = [
  ['a malformed item', base('- **A1 A** a.', C1), /^line 3: A1 must look like/],
  ['a malformed link', base(A1, C1, '- **L1** C1 to C1'), /^line 7: L1 must look like/],
  ['a duplicate id', base(A1, `${C1}\n${C1}`), /^line 6: C1 is used twice/],
  ['an unknown area', base(`${A1}`, '- **C1 C** (A2, ui): c.'), /^line 5: C1 refers to A2/],
  ['an unknown concept in a link', base(A1, C1, '- **L1** C1 -> C9: x'), /^line 7: L1 refers to C9/],
  ['an unknown kind', base(A1, '- **C1 C** (A1, magic): c.'), /^line 5: C1 has the kind "magic"/],
  ['a missing kind', base(A1, '- **C1 C** (A1): c.'), /^line 5: C1 needs an area and a kind/],
  ['a missing area and kind', base(A1, '- **C1 C**: c.'), /^line 5: C1 needs an area and a kind/],
  ['an area with no concepts', base(`${A1}\n- **A2 B**: b.`, C1), /^line 4: A2 has no concepts/],
  ['a self-link', base(A1, C1, '- **L1** C1 -> C1: me'), /^line 7: L1 links C1 to itself/],
  ['a path with an unknown concept', base(A1, C1, '', 'Path: C1, C7\n'), /^line 2: Path names C7/],
  ['more than 8 areas', base(many(9, (i) => `- **A${i} A**: a.`), many(9, (i) => `- **C${i} C** (A${i}, ui): c.`)), /^line 11: more than 8 areas/],
  ['more than 30 concepts', base(A1, many(31, (i) => `- **C${i} C** (A1, ui): c.`)), /^line 35: more than 30 concepts/],
  ['more than 60 links', base(A1, `${C1}\n- **C2 D** (A1, ui): d.`, many(61, (i) => `- **L${i}** C1 -> C2: x`)), /^line 68: more than 60 links/],
];
for (const [name, text, message] of errors) {
  test(`error: ${name}`, () => assert.throws(() => parseStudy(text), (error) => message.test(error.message) || assert.fail(error.message)));
}

test('the caps themselves are allowed', () => {
  const study = parseStudy(base(many(8, (i) => `- **A${i} A**: a.`), many(30, (i) => `- **C${i} C** (A${(i % 8) + 1}, ui): c.`), many(60, (i) => `- **L${i}** C1 -> C2: x`)));
  assert.equal(study.links.length, 60);
});

test('hostile text stays as plain strings', () => {
  const hostile = '</script><img src=x onerror=alert(1)>';
  const study = parseStudy(`# Study: ${hostile}\n## Areas\n- **A1 A**: ${hostile}\n## Concepts\n- **C1 C** (A1, ui): ${hostile}\n  Sources: javascript:alert(1), ${hostile}\n`);
  assert.equal(study.title, hostile);
  assert.deepEqual(study.concepts[0].sources, ['javascript:alert(1)', hostile]);
  assert.equal(study.areas[0].text, hostile);
});
