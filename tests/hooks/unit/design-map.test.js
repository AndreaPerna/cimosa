'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { parseMap } = require('../../../skills/plan-workflow/map');
const { parsePlan } = require('../../../skills/plan-workflow/preview');

const steps = ['S1', 'S2'];
const map = (...lines) => ['# Design', '', '## Map', '', ...lines].join('\n');
const one = '- **C1 One** (same): text';
const two = '- **C2 Two** (same): text';
const added = '- **C3 Three** (new; S1): text';
const gone = '- **C4 Four** (removed; S2): text';
const componentLines = (count) => Array.from({ length: count }, (_, i) => `- **C${i + 1} Box** (same): text`);
const linkLines = (count) => {
  const ends = [];
  for (let from = 1; from <= 7; from++) for (let to = 1; to <= 7; to++) if (from !== to) ends.push(`- C${from} -> C${to}`);
  return ends.slice(0, count);
};

test('a design without a Map section has no map', () => {
  for (const source of [
    '',
    '# Design\n\n## Maps\n\n- anything',
    '# Design\n\n### Map\n\n- anything',
    '# Design\n\n```md\n## Map\n```',
    '# Design\n\n  ~~~~\n## Map\n  ~~~\n## Map\n  ~~~~',
    '# Design\n\n```\n## Other, never closed',
  ]) assert.equal(parseMap(source, steps), null, source);
});

const source = [
  '# Design',
  '',
  '```',
  '## Map',
  '```',
  '',
  '## Map  ',
  '',
  '* **C1 Old reader** (removed; S2): reads.',
  '  More about it.',
  '',
  '  - first',
  '  - second',
  '  ````',
  '## not a heading',
  '  ```',
  '  ````',
  '+ **C2 Store** (same): keeps.',
  '- **C3 New reader** (new; S1, S2): reads better.',
  '- **C4 Page** (changed; S1): shows.',
  '',
  '- C1 -> C2: reads',
  '* C3 -> C2',
  '+ C2 -> C4 (new): feeds',
  '- C4 -> C2 (removed):',
  '- C3 -> C4 (new)',
  '- C4 -> C1',
  '- C4 -> C3',
  '',
  '## After',
  'not part of the map',
].join('\n');

test('the section becomes components with their details and links with their status', () => {
  const component = (id, title, status, linked, text, body = []) => ({ id, title, status, steps: linked, text, body });
  const link = (from, to, status, label = '') => ({ from, to, status, label });
  assert.deepEqual(parseMap(source, steps), {
    components: [
      component('C1', 'Old reader', 'removed', ['S2'], 'reads.', [{ text: 'More about it.' }, { items: ['first', 'second'] }, { code: '## not a heading\n```' }]),
      component('C2', 'Store', 'same', [], 'keeps.'),
      component('C3', 'New reader', 'new', ['S1', 'S2'], 'reads better.'),
      component('C4', 'Page', 'changed', ['S1'], 'shows.'),
    ],
    links: [
      link('C1', 'C2', 'removed', 'reads'),
      link('C3', 'C2', 'new'),
      link('C2', 'C4', 'new', 'feeds'),
      link('C4', 'C2', 'removed'),
      link('C3', 'C4', 'new'),
      link('C4', 'C1', 'removed'),
      link('C4', 'C3', 'new'),
    ],
  });
});

test('Windows line endings and a byte order mark change nothing in the map', () => {
  assert.deepEqual(parseMap('\uFEFF' + source.replace(/\n/g, '\r\n'), steps), parseMap(source, steps));
  assert.equal(parseMap('\uFEFF## Map\r\n' + one, steps).components.length, 1);
});

test('the limits themselves are accepted', () => {
  const found = parseMap(map(...componentLines(15), ...linkLines(30)), steps);
  assert.deepEqual([found.components.length, found.links.length], [15, 30]);
  parseMap(map(`- **C1 ${'t'.repeat(30)}** (same): text`, two, `- C1 -> C2: ${'l'.repeat(40)}`), steps);
});

test('the map of this feature is read', () => {
  const read = (name) => fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'plans', 'design-map', name), 'utf8');
  const found = parseMap(read('design.md'), parsePlan(read('plan.md')).steps.map(({ id }) => id));
  assert.deepEqual([found.components.length, found.links.length], [10, 12]);
});

// The map starts on line 3, so its first line is line 5.
const unknown = 'this line is not a component, a link or a detail of a component';
const shape = (id) => `${id} must look like "- **${id} Title** (status; S1): text", where status is new, changed, removed or same`;
for (const [name, text, line, message] of [
  ['a paragraph in the section', map(one, 'Some text.'), 6, unknown],
  ['an unindented code block in the section', map(one, '```', '```'), 6, unknown],
  ['a subheading in the section', map(one, '### More'), 6, unknown],
  ['an indented line before every component', map('  detail', one), 5, unknown],
  ['a component without a status', map('- **C1 One**: text'), 5, shape('C1')],
  ['an unknown status', map('- **C1 One** (old; S1): text'), 5, shape('C1')],
  ['a second Map section', map(one, '## Other', '## Map'), 7, 'there is a second "## Map" section'],
  ['a detail under a link', map(one, two, '- C1 -> C2', '', '  detail'), 9, 'a link has no detail lines'],
  ['a code block that never closes in the section', map(one, '  ```', two), 6, 'this code block never closes'],
  ['a code block that never closes before the section', ['```', map(one)].join('\n'), 1, 'this code block never closes'],
  ['a code used twice', map(one, one), 6, 'C1 is used twice'],
  ['a link to itself', map(one, '- C1 -> C1'), 6, 'C1 -> C1 links a component to itself'],
  ['a link from a missing component', map(one, '- C9 -> C1'), 6, 'C9 -> C1 points to C9, which is not a component'],
  ['a link to a missing component', map(one, '- C1 -> C9'), 6, 'C1 -> C9 points to C9, which is not a component'],
  ['two links with the same ends', map(one, two, '- C1 -> C2: a', '- C1 -> C2: b'), 8, 'C1 -> C2 is written twice'],
  ['a step that is not in the plan', map('- **C1 One** (new; S1, S9): text'), 5, 'C1 refers to S9, which is not a step'],
  ['a new component without a step', map('- **C1 One** (new): text'), 5, 'C1 is new and has no step'],
  ['a changed component without a step', map('- **C1 One** (changed;): text'), 5, 'C1 is changed and has no step'],
  ['a removed component without a step', map('- **C1 One** (removed): text'), 5, 'C1 is removed and has no step'],
  ['an unchanged component with a step', map('- **C1 One** (same; S1): text'), 5, 'C1 is same and has a step'],
  ['a link marked new with a removed end', map(one, gone, '- C1 -> C4 (new)'), 7, 'C1 -> C4 is marked new, but one of its ends is removed'],
  ['a link marked removed with a new end', map(one, added, '- C3 -> C1 (removed)'), 7, 'C3 -> C1 is marked removed, but one of its ends is new'],
  ['a link between a new and a removed component', map(added, gone, '- C3 -> C4'), 7, 'C3 -> C4 joins a new and a removed component'],
  ['a section without components', map(''), 3, 'the map has no components'],
  ['links without components', map('- C1 -> C2'), 3, 'the map has no components'],
  ['16 components', map(...componentLines(16)), 20, 'the map has more than 15 components'],
  ['31 links', map(...componentLines(7), ...linkLines(31)), 42, 'the map has more than 30 links'],
  ['a long title', map(`- **C1 ${'t'.repeat(31)}** (same): text`), 5, 'the title of C1 is longer than 30 characters'],
  ['a long label', map(one, two, `- C1 -> C2: ${'l'.repeat(41)}`), 7, 'the label of C1 -> C2 is longer than 40 characters'],
]) {
  test(`${name} is refused with the line of the map`, () => {
    assert.throws(() => parseMap(text, steps), { message: `design.md line ${line}: ${message}` });
  });
}

const vendorDirectory = path.join(__dirname, '..', '..', '..', 'skills', 'plan-workflow', 'vendor');
const dagreFile = path.join(vendorDirectory, 'dagre.mjs');

test('the included dagre loads offline and places two linked boxes left to right without overlap', async () => {
  const { graphlib, layout } = await import(pathToFileURL(dagreFile).href);
  const graph = new graphlib.Graph();
  graph.setGraph({ rankdir: 'LR' });
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setNode('C1', { width: 100, height: 40 });
  graph.setNode('C2', { width: 100, height: 40 });
  graph.setEdge('C1', 'C2');
  layout(graph);
  const from = graph.node('C1');
  const to = graph.node('C2');
  assert.ok(from.x + from.width / 2 < to.x - to.width / 2, `${from.x} ${to.x}`);
});

test('the included dagre is the file whose SHA-256 is written in its README', () => {
  const recorded = fs.readFileSync(path.join(vendorDirectory, 'README.md'), 'utf8').match(/\b[0-9a-f]{64}\b/);
  assert.ok(recorded, 'a SHA-256 in vendor/README.md');
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(dagreFile)).digest('hex'), recorded[0]);
});
