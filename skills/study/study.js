'use strict';
// Adapted from skills/plan-workflow/preview.js (R3): the parser and the line-numbered errors follow parsePlan.
// Usage (S3): node study.js <study.md> [--no-open]

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const FOLDER_PREFIX = 'cimosa-study-';
const DAY_MS = 24 * 60 * 60 * 1000;
const KINDS = ['data', 'logic', 'ui', 'test', 'config', 'docs', 'security'];
const CAPS = { areas: 8, concepts: 30, links: 60 };
const GROUPS = { Areas: 'A', Concepts: 'C', Links: 'L', Chapters: 'K' };
const CODED_ITEM = /^[-*+] \*\*([ACLK]\d+)\b/;
const ITEM = {
  K: /^[-*+] \*\*(K\d+) (.+?)\*\*(?: \(([^)]*)\))?: *(.*)$/,
  A: /^[-*+] \*\*(A\d+) (.+?)\*\*: *(.*)$/,
  C: /^[-*+] \*\*(C\d+) (.+?)\*\*(?: \(([^)]*)\))?: *(.*)$/,
  L: /^[-*+] \*\*(L\d+)\*\* (C\d+) -> (C\d+): *(.*)$/,
};
const BULLET = /^\s*[-*+] (.*)$/;

const lineError = (index, message) => new Error(`line ${index + 1}: ${message}`);

// Lines of Markdown to paragraphs ({ text }) and lists ({ items }). Line breaks are kept.
// shortcut: no code fences, a "- **C1 ..." line inside a fence would be read as an item; add fence handling if studies need code blocks.
function toBlocks(lines) {
  const blocks = [];
  let open = null;
  for (const line of lines) {
    const bullet = BULLET.exec(line);
    if (line.trim() === '') {
      open = null;
    } else if (bullet) {
      if (!open?.items) blocks.push((open = { items: [] }));
      open.items.push(bullet[1].trim());
    } else if (open?.items) {
      open.items.push(`${open.items.pop()}\n${line.trim()}`);
    } else if (open) {
      open.text += `\n${line.trim()}`;
    } else {
      blocks.push((open = { text: line.trim() }));
    }
  }
  return blocks;
}

function parseItem(line, index, letter) {
  const match = ITEM[letter].exec(line);
  if (!match) {
    const shape = { K: '- **K1 Title** (C1, C2): goal', A: '- **A1 Title**: text', C: '- **C1 Title** (A1, kind): text', L: '- **L1** C1 -> C2: label' }[letter];
    throw lineError(index, `${CODED_ITEM.exec(line)[1]} must look like "${shape}"`);
  }
  const [id] = match.slice(1);
  if (letter === 'A') return { id, title: match[2], text: match[3], index };
  if (letter === 'L') return { id, from: match[2], to: match[3], label: match[4], index };
  if (letter === 'K') {
    const listed = (match[3] ?? '').split(',').map((part) => part.trim()).filter(Boolean);
    if (listed.some((concept) => !/^C\d+$/.test(concept))) throw lineError(index, `${id} must list concepts: "(C1, C2)"`);
    return { id, title: match[2], goal: match[4], concepts: listed, lines: [], index };
  }
  const [area, kind, ...extra] = (match[3] ?? '').split(',').map((part) => part.trim());
  if (!/^A\d+$/.test(area ?? '') || !kind || extra.length) throw lineError(index, `${id} needs an area and a kind: "(A1, kind)"`);
  if (!KINDS.includes(kind)) throw lineError(index, `${id} has the kind "${kind}", which is not one of ${KINDS.join('|')}`);
  return { id, title: match[2], area, kind, text: match[4], files: [], sources: [], lines: [], index };
}

// With chapters (D10) the caps of D5 apply to each chapter, and these apply to the whole study.
const CHAPTER_CAPS = { chapters: 8, areas: 24, concepts: 120, links: 240 };

function checkChapters({ chapters, areas, concepts, links }) {
  const conceptIds = new Set(concepts.map(({ id }) => id));
  const owner = new Map();
  for (const { id, concepts: listed, index } of chapters) {
    if (!listed.length) throw lineError(index, `${id} has no concepts`);
    for (const concept of listed) {
      if (!conceptIds.has(concept)) throw lineError(index, `${id} refers to ${concept}, which is not a concept`);
      if (owner.get(concept) === id) throw lineError(index, `${concept} is listed twice in ${id}`);
      if (owner.has(concept)) throw lineError(index, `${concept} is in ${owner.get(concept)} and in ${id}: a concept belongs to one chapter`);
      owner.set(concept, id);
    }
  }
  for (const { id, index } of concepts) {
    if (!owner.has(id)) throw lineError(index, `${id} is in no chapter`);
  }
  for (const [name, list] of Object.entries({ chapters, areas, concepts, links })) {
    if (list.length > CHAPTER_CAPS[name]) throw lineError(list[CHAPTER_CAPS[name]].index, `more than ${CHAPTER_CAPS[name]} ${name}: split the study`);
  }
  const areaOf = new Map(concepts.map(({ id, area }) => [id, area]));
  for (const { id, concepts: listed, index } of chapters) {
    const inside = new Set(listed);
    const used = new Set(listed.map((concept) => areaOf.get(concept)));
    const count = { areas: used.size, concepts: listed.length, links: links.filter(({ from, to }) => inside.has(from) && inside.has(to)).length };
    for (const name of Object.keys(count)) {
      if (count[name] > CAPS[name]) throw lineError(index, `${id} has more than ${CAPS[name]} ${name}: split the chapter`);
    }
  }
}

function checkStudy({ areas, concepts, links, chapters, path, pathIndex }) {
  const seen = new Set();
  for (const { id, index } of [...areas, ...concepts, ...links, ...chapters]) {
    if (seen.has(id)) throw lineError(index, `${id} is used twice`);
    seen.add(id);
  }
  if (!chapters.length) {
    for (const [name, list] of Object.entries({ areas, concepts, links })) {
      if (list.length > CAPS[name]) throw lineError(list[CAPS[name]].index, `more than ${CAPS[name]} ${name}: split the study`);
    }
  }
  const areaIds = new Set(areas.map(({ id }) => id));
  const conceptIds = new Set(concepts.map(({ id }) => id));
  for (const { id, area, index } of concepts) {
    if (!areaIds.has(area)) throw lineError(index, `${id} refers to ${area}, which is not an area`);
  }
  for (const { id, index } of areas) {
    if (!concepts.some(({ area }) => area === id)) throw lineError(index, `${id} has no concepts`);
  }
  for (const { id, from, to, index } of links) {
    const missing = [from, to].find((end) => !conceptIds.has(end));
    if (missing) throw lineError(index, `${id} refers to ${missing}, which is not a concept`);
    if (from === to) throw lineError(index, `${id} links ${from} to itself`);
  }
  const unknown = path.find((id) => !conceptIds.has(id));
  if (unknown) throw lineError(pathIndex, `Path names ${unknown}, which is not a concept`);
  if (chapters.length) checkChapters({ chapters, areas, concepts, links });
}

// Only the codes (A1, C1, L1, K1) inside "## Areas", "## Concepts", "## Links" and "## Chapters" decide what an item is. Other text is kept.
function parseStudy(source) {
  const lines = source.replace(/^﻿/, '').split(/\r?\n/);
  const intro = { title: '', lines: [] };
  const sections = [intro];
  const items = { A: [], C: [], L: [], K: [] };
  let title = '';
  let scope = '';
  let path = [];
  let pathIndex = 0;
  let item = null;

  lines.forEach((line, index) => {
    const section = sections.at(-1);
    const letter = Object.hasOwn(GROUPS, section.title) ? GROUPS[section.title] : undefined;
    const indented = /^\s/.test(line) || line === '';
    if (!indented) item = null;
    if (/^# /.test(line) && !title) {
      title = line.slice(2).replace(/^Study:\s*/, '').trim();
    } else if (/^##? /.test(line)) {
      sections.push({ title: line.replace(/^#+ /, '').trim(), lines: [] });
    } else if (section === intro && /^Scope:/.test(line)) {
      scope = line.slice(6).trim();
    } else if (section === intro && /^Path:/.test(line)) {
      path = line.slice(5).split(/[\s,]+/).filter(Boolean);
      pathIndex = index;
    } else if (letter && CODED_ITEM.test(line)) {
      if (CODED_ITEM.exec(line)[1][0] !== letter) throw lineError(index, `${CODED_ITEM.exec(line)[1]} does not belong in "## ${section.title}"`);
      const parsed = parseItem(line, index, letter);
      items[letter].push(parsed);
      item = letter === 'C' || letter === 'K' ? parsed : null;
    } else if (letter && /^[-*+] \*\*/.test(line)) {
      throw lineError(index, `this item has no valid code (A1, C1 or L1): "${line.slice(0, 40)}"`);
    } else if (item) {
      const list = /^\s*(Files|Sources):\s*(.*)$/.exec(line);
      if (list && item.files) item[list[1].toLowerCase()].push(...list[2].split(', ').map((part) => part.trim()).filter(Boolean));
      else item.lines.push(line);
    } else if (!letter) {
      section.lines.push(line);
    }
  });

  checkStudy({ areas: items.A, concepts: items.C, links: items.L, chapters: items.K, path, pathIndex });

  return {
    title: title || 'Study',
    scope,
    overview: toBlocks(intro.lines),
    areas: items.A.map(({ index, ...rest }) => rest),
    concepts: items.C.map(({ lines: body, index, ...rest }) => ({ ...rest, details: toBlocks(body) })),
    links: items.L.map(({ index, ...rest }) => rest),
    chapters: items.K.map(({ lines: body, index, ...rest }) => ({ ...rest, details: toBlocks(body) })),
    path,
    sections: sections.slice(1).filter((section) => !Object.hasOwn(GROUPS, section.title)).map((section) => ({ title: section.title, body: toBlocks(section.lines) })).filter((section) => section.body.length > 0),
  };
}

// Same as preview.js: the JSON goes into the page with "<" escaped, so no text can close the script tag.
function renderPage(study, studyPath) {
  const template = fs.readFileSync(path.join(__dirname, 'study.html'), 'utf8');
  const data = JSON.stringify({ ...study, studyPath }).replaceAll('<', '\\u003c');
  return template.replace('__STUDY__', () => data);
}

function deleteOldStudies(dir = os.tmpdir()) {
  for (const name of fs.readdirSync(dir)) {
    if (!name.startsWith(FOLDER_PREFIX)) continue;
    const folder = path.join(dir, name);
    try {
      const stats = fs.lstatSync(folder);
      if (stats.isDirectory() && Date.now() - stats.mtimeMs > DAY_MS) fs.rmSync(folder, { recursive: true });
    } catch {
      // Another user's folder, or one already deleted: the page does not depend on it.
    }
  }
}

// Copied from preview.js; a test keeps the two the same (D6: no config read here).
function openerFor(platform, env) {
  if (env.SSH_CONNECTION) return null;
  if (platform === 'win32') return path.join(env.SystemRoot || 'C:/Windows', 'explorer.exe');
  if (platform === 'darwin') return '/usr/bin/open';
  return env.DISPLAY || env.WAYLAND_DISPLAY ? 'xdg-open' : null;
}

function openPage(page) {
  const opener = openerFor(process.platform, process.env);
  if (!opener) return;
  const child = spawn(opener, [page], { detached: true, stdio: 'ignore' });
  child.on('error', () => {}); // the printed path is enough to open it by hand
  child.unref();
}

function main([studyArgument, option]) {
  if (!studyArgument) throw new Error('give the path of study.md');
  const studyPath = path.resolve(studyArgument);
  const html = renderPage(parseStudy(fs.readFileSync(studyPath, 'utf8')), path.relative(process.cwd(), studyPath));
  deleteOldStudies();
  const page = path.join(fs.mkdtempSync(path.join(os.tmpdir(), FOLDER_PREFIX)), 'study.html');
  fs.writeFileSync(page, html);
  if (option !== '--no-open') openPage(page);
  return `Study page: ${page}`;
}

if (require.main === module) {
  try {
    console.log(main(process.argv.slice(2)));
  } catch (error) {
    console.error(`Study page not made: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { parseStudy, renderPage, openerFor, deleteOldStudies };
