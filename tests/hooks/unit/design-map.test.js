'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { parseMap, placeMap, levelHeights } = require('../../../skills/plan-workflow/map');
const { parsePlan } = require('../../../skills/plan-workflow/preview');

const steps = ['S1', 'S2'];
// The map of a real feature, with the step codes of its plan.
const featureMap = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'design-map.md'), 'utf8');
const featureSteps = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'];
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

test('the map format shown in the skill can be read by the script', () => {
  const skill = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'skills', 'plan-workflow', 'SKILL.md'), 'utf8');
  const [plan, design] = [...skill.matchAll(/```markdown\r?\n(.*?)```/gs)].map(([, block]) => block.replace(/^ {3}/gm, ''));
  // The plan example cites S2 without writing it, as in the test of the plan format.
  const linked = parsePlan(`${plan}\n- [ ] **S2 Second** (ui): text`).steps.map(({ id }) => id);
  const { components, links } = parseMap(design, linked);
  assert.deepEqual(components.map(({ status }) => status).sort(), ['changed', 'new', 'removed', 'same']);
  assert.ok(links.some(({ label }) => label) && links.some(({ label }) => !label));
});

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

test('the map of a real feature is read', () => {
  const found = parseMap(featureMap, featureSteps);
  assert.deepEqual([found.components.length, found.links.length], [10, 12]);
});

test('the section ends at a heading of level 1 too', () => {
  assert.equal(parseMap(map(one, '# Appendix', 'not part of the map'), steps).components.length, 1);
});

test('heights that differ by less than 6 become equal', () => {
  const heights = [16, 10, 15, 21.9, 100];
  assert.deepEqual(heights.map(levelHeights(heights)), [16, 10, 10, 16, 100]);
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
  ['an indented component', map(one, '  - **C2 Two** (same): text'), 6, 'a component or a link cannot be indented'],
  ['an indented link', map(one, two, '  - C1 -> C2: reads'), 7, 'a component or a link cannot be indented'],
  ['an indented component before every component', map('  * **C1 One** (same): text'), 5, 'a component or a link cannot be indented'],
  ['an indented link under a link', map(one, two, '- C1 -> C2', '\t+ C2 -> C1'), 8, 'a component or a link cannot be indented'],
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

test('lines that look like components or links stay details inside a code block', () => {
  const found = parseMap(map(one, '  ```', '  - **C2 Two** (same): text', '  - C1 -> C2', '  ```'), steps);
  assert.deepEqual(found.components[0].body, [{ code: '- **C2 Two** (same): text\n- C1 -> C2' }]);
});

// Placement. The geometry below is read from the returned numbers and the path string only:
// sign at (x, y), gap radius 13 around it, title baseline at y + 32, status at y + 49, labels 13px on their baseline.
const signBox = ({ x, y, width }) => ({ left: x - width / 2, right: x + width / 2, top: y - 13, bottom: y + 54 });
const titleBox = (component) => ({ ...signBox(component), top: component.y + 18 });
const labelBox = ({ labelAt: { x, y, width } }) => ({ left: x - width / 2, right: x + width / 2, top: y - 11, bottom: y + 4 });
const inside = ({ x, y }, box) => x > box.left && x < box.right && y > box.top && y < box.bottom;
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

// Points every pixel or less along a path made of M, L and Q.
function samplePath(d) {
  assert.match(d, /^M[-\d.,]+(?:L[-\d.,]+|Q[-\d.,]+ [-\d.,]+)+$/);
  const points = [];
  let last;
  for (const [, command, values] of d.matchAll(/([MLQ])([^MLQ]+)/g)) {
    const found = values.trim().split(' ').map((pair) => pair.split(',').map(Number));
    if (command === 'M') {
      [last] = found;
      points.push({ x: last[0], y: last[1] });
      continue;
    }
    const end = found.at(-1);
    const control = command === 'Q' ? found[0] : [(last[0] + end[0]) / 2, (last[1] + end[1]) / 2];
    const count = Math.ceil(Math.hypot(control[0] - last[0], control[1] - last[1]) + Math.hypot(end[0] - control[0], end[1] - control[1])) + 1;
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const at = (axis) => (1 - t) ** 2 * last[axis] + 2 * t * (1 - t) * control[axis] + t ** 2 * end[axis];
      points.push({ x: at(0), y: at(1) });
    }
    last = end;
  }
  return points;
}

function checkPlacement({ components, links, area }) {
  const byId = new Map(components.map((component) => [component.id, component]));
  const limits = { left: area.x, right: area.x + area.width, top: area.y, bottom: area.y + area.height };
  const within = (box, name) => assert.ok(box.left >= limits.left && box.right <= limits.right && box.top >= limits.top && box.bottom <= limits.bottom, `${name} leaves the drawing area`);

  components.forEach((component, i) => {
    assert.ok(component.width >= component.title.length * 8.5, `${component.id} has no room for its title`);
    within(signBox(component), component.id);
    for (const other of components.slice(i + 1)) assert.ok(!overlap(signBox(component), signBox(other)), `${component.id} covers ${other.id}`);
  });

  links.forEach((link, i) => {
    const name = `${link.from} -> ${link.to}`;
    const from = byId.get(link.from);
    const to = byId.get(link.to);
    const points = samplePath(link.d);
    assert.ok(Math.hypot(points[0].x - from.x, points[0].y - from.y) < 1, `${name} does not start at its sign`);
    assert.ok(Math.hypot(points.at(-1).x - to.x, points.at(-1).y - to.y) < 1, `${name} does not end at its sign`);
    for (const [end, list] of [[from, points], [to, points.toReversed()]]) {
      const past = list.findIndex((point) => Math.abs(point.x - end.x) > end.width / 2);
      assert.ok(list.slice(0, past).every((point) => Math.abs(point.y - end.y) < 1), `${name} is not horizontal next to ${end.id}`);
    }
    // Only what reaches the bounds of the path can touch it: the rest is skipped, to keep the test fast.
    const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
    const reach = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    within({ left: reach.left + 0.1, right: reach.right - 0.1, top: reach.top + 0.1, bottom: reach.bottom - 0.1 }, name);
    const near = (box) => box.left <= reach.right && reach.left <= box.right && box.top <= reach.bottom && reach.top <= box.bottom;
    const signs = components.filter((component) => component !== from && component !== to && near({ left: component.x - 13, right: component.x + 13, top: component.y - 13, bottom: component.y + 13 }));
    const texts = [
      ...components.map((component) => [`the title of ${component.id}`, titleBox(component)]),
      ...links.filter((other) => other !== link && other.label).map((other) => [`the label of ${other.from} -> ${other.to}`, labelBox(other)]),
    ].filter(([, box]) => near(box));
    for (const point of points) {
      for (const [text, box] of texts) if (inside(point, box)) assert.fail(`${name} crosses ${text}`);
      for (const { id, x, y } of signs) if ((point.x - x) ** 2 + (point.y - y) ** 2 <= 13 ** 2) assert.fail(`${name} passes through the sign of ${id}`);
    }

    assert.ok(link.labelAt.width >= link.label.length * 6.5, `${name} has no room for its label`);
    within(labelBox(link), `the label of ${name}`);
    for (const component of components) assert.ok(!overlap(labelBox(link), signBox(component)), `the label of ${name} covers ${component.id}`);
    for (const other of links.slice(i + 1)) assert.ok(!overlap(labelBox(link), labelBox(other)), `the label of ${name} covers that of ${other.from} -> ${other.to}`);

    // The arrowhead lies on the path, after the label, and points the way the path runs there.
    const { x, y, direction } = link.arrow;
    let nearest = 0;
    points.forEach((point, j) => {
      if (Math.hypot(point.x - x, point.y - y) < Math.hypot(points[nearest].x - x, points[nearest].y - y)) nearest = j;
    });
    assert.ok(Math.hypot(points[nearest].x - x, points[nearest].y - y) <= 1, `the arrowhead of ${name} is off its path`);
    const run = points[Math.min(nearest + 3, points.length - 1)].x - points[Math.max(nearest - 3, 0)].x;
    assert.equal(direction, run > 0 ? 'right' : 'left', `the arrowhead of ${name} points the wrong way`);
    const sign = direction === 'right' ? 1 : -1;
    assert.ok((x - link.labelAt.x) * sign > (link.label.length * 6.5) / 2, `the arrowhead of ${name} is not after its label`);
  });
}

function generatedMap(seed) {
  let state = seed;
  const random = (limit) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) % limit);
  };
  const dense = seed % 3 === 0;
  const text = (limit) => 'm'.repeat(random(4) === 0 ? limit : 1 + random(limit));
  const components = Array.from({ length: dense ? 15 : 1 + random(15) }, (_, i) => ({ id: `C${i + 1}`, title: text(30), status: 'same', steps: [], text: '', body: [] }));
  const pairs = components.flatMap(({ id: from }) => components.filter(({ id }) => id !== from).map(({ id: to }) => ({ from, to })));
  const count = Math.min(pairs.length, dense ? 30 : random(31));
  const links = Array.from({ length: count }, () => ({ ...pairs.splice(random(pairs.length), 1)[0], status: 'same', label: random(3) === 0 ? '' : text(40) }));
  return { components, links };
}

test('generated maps are placed with nothing covered and every arrowhead towards the end of its link', async () => {
  let backwards = 0;
  for (let seed = 1; seed <= 600; seed++) {
    try {
      const placed = await placeMap(generatedMap(seed));
      checkPlacement(placed);
      backwards += placed.links.filter((link) => link.arrow.direction === 'left').length;
    } catch (error) {
      error.message = `seed ${seed}: ${error.message}`;
      throw error;
    }
  }
  assert.ok(backwards > 100, `only ${backwards} links run from right to left`);
});

test('the map of a real feature is placed, and the parsed map is left as it was', async () => {
  const parsed = parseMap(featureMap, featureSteps);
  const before = structuredClone(parsed);
  const placed = await placeMap(parsed);
  checkPlacement(placed);
  assert.deepEqual(parsed, before);
  assert.deepEqual(await placeMap(parsed), placed);
  assert.deepEqual(placed.components.map(({ x, y, width, ...rest }) => rest), before.components);
  assert.deepEqual(placed.links.map(({ d, labelAt, arrow, ...rest }) => rest), before.links);
});

const vendorDirectory =path.join(__dirname, '..', '..', '..', 'skills', 'plan-workflow', 'vendor');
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
