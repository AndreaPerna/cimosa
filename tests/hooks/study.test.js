'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parseStudy, renderPage, openerFor, deleteOldStudies } = require('../../skills/study/study');
const { openerFor: previewOpenerFor } = require('../../skills/plan-workflow/preview');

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

test('a heading named like an Object property is free text', () => {
  const study = parseStudy('# Study: X\n## Areas\n- **A1 A**: a.\n## Concepts\n- **C1 C** (A1, ui): c.\n## constructor\n- **C9 no** text\n');
  assert.deepEqual(study.sections, [{ title: 'constructor', body: [{ items: ['**C9 no** text'] }] }]);
});

test('error: a bold bullet that is not a coded item', () => {
  assert.throws(() => parseStudy(base(A1, '- **C1x C** (A1, ui): c.')), /^Error: line 5: /);
});

test('error: an item under the wrong section', () => {
  assert.throws(() => parseStudy(base(A1, C1, '- **C1 C** (A1, ui): c.')), /^Error: line 7: C1 does not belong in "## Links"/);
});

test('a BOM and CRLF line ends parse like plain text', () => {
  assert.deepEqual(parseStudy(`﻿${example.replaceAll('\n', '\r\n')}`), parseStudy(example));
});

test('Files splits on a comma and a space', () => {
  const study = parseStudy('# Study: X\n## Areas\n- **A1 A**: a.\n## Concepts\n- **C1 C** (A1, ui): c.\n  Files: a.ts:12-30, b.ts\n');
  assert.deepEqual(study.concepts[0].files, ['a.ts:12-30', 'b.ts']);
});

test('hostile text stays as plain strings', () => {
  const hostile = '</script><img src=x onerror=alert(1)>';
  const study = parseStudy(`# Study: ${hostile}\n## Areas\n- **A1 A**: ${hostile}\n## Concepts\n- **C1 C** (A1, ui): ${hostile}\n  Sources: javascript:alert(1), ${hostile}\n`);
  assert.equal(study.title, hostile);
  assert.deepEqual(study.concepts[0].sources, ['javascript:alert(1)', hostile]);
  assert.equal(study.areas[0].text, hostile);
});

// S2: the page
const skillsDir = path.join(__dirname, '..', '..', 'skills');
const studyHtml = fs.readFileSync(path.join(skillsDir, 'study', 'study.html'), 'utf8');
const planHtml = fs.readFileSync(path.join(skillsDir, 'plan-workflow', 'preview.html'), 'utf8');
const policyOf = (html) => /<meta http-equiv="Content-Security-Policy" content="[^"]*">/.exec(html)?.[0];

test('the page has the same CSP as the plan page, before any style', () => {
  assert.ok(policyOf(studyHtml));
  assert.equal(policyOf(studyHtml), policyOf(planHtml));
  assert.ok(studyHtml.indexOf(policyOf(studyHtml)) < studyHtml.indexOf('<style'));
});

test('the page loads nothing and writes no HTML', () => {
  assert.doesNotMatch(studyHtml, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\b|@import/);
  assert.doesNotMatch(studyHtml, /\b(src|href)\s*=|url\((?!#)/);
  assert.deepEqual(studyHtml.match(/https?:[^'"\s]*/g), ['http://www.w3.org/2000/svg']);
  assert.match(studyHtml, /^<!doctype html>\s*<!--[^>]*skills\/plan-workflow\/preview\.html/);
});

test('the page has one __STUDY__ placeholder and renderPage fills it with escaped JSON', () => {
  assert.equal(studyHtml.split('__STUDY__').length, 2);
  const hostile = '</script><b>';
  const study = parseStudy(`# Study: ${hostile}\n## Areas\n- **A1 A**: a.\n## Concepts\n- **C1 C** (A1, ui): $& c.\n`);
  const page = renderPage(study, 'docs/study/x/study.md');
  assert.ok(!page.includes('__STUDY__'));
  assert.equal(page.split('</script>').length, studyHtml.split('</script>').length);
  const json = />(\{.*\})<\/script>/.exec(page)[1];
  assert.deepEqual(JSON.parse(json), { ...study, studyPath: 'docs/study/x/study.md' });
  assert.match(json, /\\u003c\/script>/);
});

test('openerFor gives the same answers as the plan preview', () => {
  const inputs = [['win32', { SystemRoot: 'D:/Win' }], ['win32', {}], ['darwin', {}], ['linux', {}], ['linux', { DISPLAY: ':0' }], ['linux', { WAYLAND_DISPLAY: 'w' }], ['win32', { SSH_CONNECTION: '1' }], ['darwin', { SSH_CONNECTION: '1' }]];
  for (const [platform, env] of inputs) assert.equal(openerFor(platform, env), previewOpenerFor(platform, env));
});

test('the page copies "Study: " first, one line per question, and never links Sources or Files', () => {
  assert.match(studyHtml, /\[`Study: \$\{study\.studyPath\}`/);
  assert.match(studyHtml, /replace\(\/\\s\*\\n\\s\*\/g, ' '\)/);
  assert.doesNotMatch(studyHtml, /createElement\('a'\)|el\('a'|<a[\s>]|\.href\b|href/);
});

// S3: the command line
const studyJs = path.join(skillsDir, 'study', 'study.js');
const makeProject = (text = example) => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-study-project-'));
  fs.mkdirSync(path.join(project, 'docs'));
  fs.writeFileSync(path.join(project, 'docs', 'study.md'), text);
  return project;
};
const runCli = (project, ...args) => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-study-tmp-'));
  const env = { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary };
  const result = spawnSync(process.execPath, [studyJs, ...args], { cwd: project, encoding: 'utf8', env });
  result.temporary = temporary;
  return result;
};

test('the CLI writes the page, prints its path and puts the study path in the data', () => {
  const project = makeProject();
  const result = runCli(project, path.join('docs', 'study.md'), '--no-open');
  assert.equal(result.status, 0, result.stderr);
  const page = /^Study page: (.+)\r?\n$/.exec(result.stdout)[1];
  try {
    assert.match(path.basename(path.dirname(page)), /^cimosa-study-/);
    const html = fs.readFileSync(page, 'utf8');
    assert.match(html, /Payment flow/);
    assert.match(html, /"studyPath":"docs[\\/]+study\.md"/);
  } finally {
    fs.rmSync(result.temporary, { recursive: true, force: true });
    fs.rmSync(project, { recursive: true, force: true });
  }
  assert.ok(page.startsWith(result.temporary), 'the page goes to the throwaway folder');
});

test('the CLI prints the error and exits 1', () => {
  const project = makeProject('# Study: X\n## Areas\n- **A1 A** a.\n');
  const bad = runCli(project, path.join('docs', 'study.md'), '--no-open');
  const missing = runCli(project);
  fs.rmSync(project, { recursive: true, force: true });
  fs.rmSync(bad.temporary, { recursive: true, force: true });
  fs.rmSync(missing.temporary, { recursive: true, force: true });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^Study page not made: line 3: A1 must look like/);
  assert.equal(bad.stdout, '');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /^Study page not made: give the path of study\.md/);
});

test('deleteOldStudies removes old cimosa-study-* folders only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-study-clean-'));
  const make = (name, ageMs) => {
    const folder = fs.mkdtempSync(path.join(dir, name));
    const time = new Date(Date.now() - ageMs);
    fs.utimesSync(folder, time, time);
    return folder;
  };
  const old = make('cimosa-study-old-', 2 * 24 * 3600 * 1000);
  const fresh = make('cimosa-study-fresh-', 1000);
  const otherOld = make('cimosa-plan-preview-old-', 2 * 24 * 3600 * 1000);
  try {
    deleteOldStudies(dir);
    assert.ok(!fs.existsSync(old));
    assert.ok(fs.existsSync(fresh));
    assert.ok(fs.existsSync(otherOld));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a click on a badge inside a concept does not count as a background click', () => {
  assert.match(studyHtml, /svg\('rect', \{ class: 'bg',/);
  assert.match(studyHtml, /addEventListener\('click', \(event\) => \{ if \(event\.target === map \|\| event\.target\.classList\.contains\('bg'\)/);
  assert.doesNotMatch(studyHtml, /tagName/);
});

// S4: the skill
const skillText = fs.readFileSync(path.join(skillsDir, 'study', 'SKILL.md'), 'utf8');

test('the SKILL.md example parses and uses only known kinds', () => {
  const block = /```markdown\r?\n(.*?)```/s.exec(skillText)[1];
  const study = parseStudy(block);
  assert.ok(study.concepts.length > 0 && study.links.length > 0);
  const kinds = /data\|logic\|ui\|test\|config\|docs\|security/.exec(skillText);
  assert.ok(kinds, 'the kinds list is in the rules');
  for (const { kind } of study.concepts) assert.ok(kinds[0].split('|').includes(kind), kind);
});

test('allowed-tools names the study.js that exists', () => {
  const command = /^allowed-tools: Bash\(node "\$\{CLAUDE_SKILL_DIR\}\/(study\.js)" \*\)$/m.exec(skillText);
  assert.ok(command);
  assert.ok(fs.existsSync(path.join(skillsDir, 'study', command[1])));
});

// R4: the layout is a pure function in the page; run it on a 8-area, 30-concept, 60-link study.
const bigStudyData = bigStudy();
function bigStudy() {
  const kinds = ['data', 'logic', 'ui', 'test', 'config', 'docs', 'security'];
  const areas = Array.from({ length: 8 }, (_, i) => `- **A${i + 1} Area ${i + 1}**: a.`).join('\n');
  const concepts = Array.from({ length: 30 }, (_, i) => `- **C${i + 1} Concept ${i + 1}** (A${(i % 8) + 1}, ${kinds[i % 7]}): c.`).join('\n');
  const links = Array.from({ length: 60 }, (_, i) => `- **L${i + 1}** C${(i % 30) + 1} -> C${((i * 7 + 3) % 30) + 1}: link ${i + 1}.`).join('\n');
  return parseStudy(`# Study: Big\nPath: C1, C5, C9\n## Areas\n${areas}\n## Concepts\n${concepts}\n## Links\n${links}\n`);
}
const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

// One crowded area (23 concepts) next to seven areas of one concept: 30 concepts in all.
const unevenStudy = parseStudy(`# Study: Uneven\n## Areas\n${many(8, (i) => `- **A${i} Area ${i}**: a.`)}\n## Concepts\n${many(30, (i) => `- **C${i} Concept ${i}** (A${i <= 23 ? 1 : i - 22}, logic): c.`)}\n`);

for (const [name, study] of [['big', bigStudyData], ['uneven', unevenStudy]]) test(`the layout puts no two islands or nodes on top of each other (${name})`, () => {
  const code = /\/\/ layout:start\r?\n(.*?)\/\/ layout:end/s.exec(studyHtml)[1];
  const { nodes, islands, pad } = new Function(`${code}; return layout;`)()(study);
  const boxes = Object.entries(nodes).map(([id, [x, y]]) => [id, [x - pad / 2, y - pad / 2, x + pad / 2, y + pad / 2]]);
  assert.equal(boxes.length, 30);
  for (const [i, [a, boxA]] of boxes.entries()) {
    for (const [b, boxB] of boxes.slice(i + 1)) assert.ok(!overlap(boxA, boxB), `${a} and ${b} overlap`);
  }
  for (const [i, a] of islands.entries()) {
    for (const b of islands.slice(i + 1)) assert.ok(!overlap(a.box, b.box), `${a.id} and ${b.id} overlap`);
  }
  for (const [id, box] of boxes) {
    const island = islands.find((it) => it.id === study.concepts.find((c) => c.id === id).area);
    assert.ok(box[0] >= island.box[0] && box[1] >= island.box[1] && box[2] <= island.box[2] && box[3] <= island.box[3], `${id} is outside its island`);
  }
});

for (const [name, study] of [['big', bigStudyData], ['uneven', unevenStudy]]) test(`every link is an axis-aligned route from pad edge to pad edge with at most 3 bends (${name})`, () => {
  const pick = (marker) => new RegExp(`// ${marker}:start\\r?\\n(.*?)// ${marker}:end`, 's').exec(studyHtml)[1];
  const { nodes, pad } = new Function(`${pick('layout')}; return layout;`)()(study);
  const routes = new Function(`${pick('route')}; return routeLinks;`)()(study.links, nodes, pad, 206);
  const onEdge = ([x, y], [cx, cy]) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) === pad / 2 && Math.abs(x - cx) <= pad / 2 && Math.abs(y - cy) <= pad / 2;
  for (const link of study.links) {
    const points = routes[link.id];
    assert.ok(points.length >= 2 && points.length <= 5, `${link.id} has ${points.length} points`);
    for (let i = 1; i < points.length; i++) assert.ok(points[i][0] === points[i - 1][0] || points[i][1] === points[i - 1][1], `${link.id} has a slanted segment`);
    assert.ok(onEdge(points[0], nodes[link.from]), `${link.id} does not start on the source edge`);
    assert.ok(onEdge(points.at(-1), nodes[link.to]), `${link.id} does not end on the target edge`);
  }
});

// Set CIMOSA_STUDY_SMOKE=1 to write a big page to the temp folder and look at it by hand.
test('writes the smoke page to the temp folder', { skip: !process.env.CIMOSA_STUDY_SMOKE }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-study-smoke-'));
  const page = path.join(folder, 'study.html');
  fs.writeFileSync(page, renderPage(bigStudyData, 'docs/study/big/study.md'));
  assert.ok(fs.statSync(page).size > 0);
});
