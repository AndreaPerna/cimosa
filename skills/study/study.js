'use strict';
// Adapted from skills/plan-workflow/preview.js (R3): the parser and the line-numbered errors follow parsePlan.
// Usage (S3): node study.js <study.md> [--no-open]

const fs = require('node:fs');
const path = require('node:path');

const KINDS = ['data', 'logic', 'ui', 'test', 'config', 'docs', 'security'];
const CAPS = { areas: 8, concepts: 30, links: 60 };
const GROUPS = { Areas: 'A', Concepts: 'C', Links: 'L' };
const CODED_ITEM = /^[-*+] \*\*([ACL]\d+)\b/;
const ITEM = {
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
    const shape = { A: '- **A1 Title**: text', C: '- **C1 Title** (A1, kind): text', L: '- **L1** C1 -> C2: label' }[letter];
    throw lineError(index, `${CODED_ITEM.exec(line)[1]} must look like "${shape}"`);
  }
  const [id] = match.slice(1);
  if (letter === 'A') return { id, title: match[2], text: match[3], index };
  if (letter === 'L') return { id, from: match[2], to: match[3], label: match[4], index };
  const [area, kind, ...extra] = (match[3] ?? '').split(',').map((part) => part.trim());
  if (!/^A\d+$/.test(area ?? '') || !kind || extra.length) throw lineError(index, `${id} needs an area and a kind: "(A1, kind)"`);
  if (!KINDS.includes(kind)) throw lineError(index, `${id} has the kind "${kind}", which is not one of ${KINDS.join('|')}`);
  return { id, title: match[2], area, kind, text: match[4], files: [], sources: [], lines: [], index };
}

function checkStudy({ areas, concepts, links, path, pathIndex }) {
  const seen = new Set();
  for (const { id, index } of [...areas, ...concepts, ...links]) {
    if (seen.has(id)) throw lineError(index, `${id} is used twice`);
    seen.add(id);
  }
  for (const [name, list] of Object.entries({ areas, concepts, links })) {
    if (list.length > CAPS[name]) throw lineError(list[CAPS[name]].index, `more than ${CAPS[name]} ${name}: split the study`);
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
}

// Only the codes (A1, C1, L1) inside "## Areas", "## Concepts" and "## Links" decide what an item is. Other text is kept.
function parseStudy(source) {
  const lines = source.replace(/^﻿/, '').split(/\r?\n/);
  const intro = { title: '', lines: [] };
  const sections = [intro];
  const items = { A: [], C: [], L: [] };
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
      item = letter === 'C' ? parsed : null;
    } else if (letter && /^[-*+] \*\*/.test(line)) {
      throw lineError(index, `this item has no valid code (A1, C1 or L1): "${line.slice(0, 40)}"`);
    } else if (item) {
      const list = /^\s*(Files|Sources):\s*(.*)$/.exec(line);
      if (list) item[list[1].toLowerCase()].push(...list[2].split(', ').map((part) => part.trim()).filter(Boolean));
      else item.lines.push(line);
    } else if (!letter) {
      section.lines.push(line);
    }
  });

  checkStudy({ areas: items.A, concepts: items.C, links: items.L, path, pathIndex });

  return {
    title: title || 'Study',
    scope,
    overview: toBlocks(intro.lines),
    areas: items.A.map(({ index, ...rest }) => rest),
    concepts: items.C.map(({ lines: body, index, ...rest }) => ({ ...rest, details: toBlocks(body) })),
    links: items.L.map(({ index, ...rest }) => rest),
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

module.exports = { parseStudy, renderPage };
