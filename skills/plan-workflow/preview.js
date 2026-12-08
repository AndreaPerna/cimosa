'use strict';
const fs = require('node:fs');
const path = require('node:path');

const CODED_ITEM = /^\s*[-*+] (?:\[[ xX]\] )?\*\*([DRS]\d+) /;
const ITEM = /^[-*+] (?:\[[ xX]\] )?\*\*([DRS]\d+) (.+?)\*\*(?: \(([^)]*)\))?: *(.*)$/;
const CHECKBOX = /^[-*+] \[[ xX]\] /;
const BULLET = /^\s*[-*+] (.*)$/;
const FENCE = /^(\s*)(`{3,}|~{3,})/;

const lineError = (index, message) => new Error(`line ${index + 1}: ${message}`);
const closesFence = (line, marker) => line.trim().startsWith(marker) && line.trim().replaceAll(marker[0], '') === '';

// Lines of Markdown to paragraphs ({ text }), lists ({ items }) and code blocks ({ code }). Line breaks are kept.
function toBlocks(lines) {
  const blocks = [];
  let open = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = FENCE.exec(line);
    const bullet = BULLET.exec(line);
    if (fence) {
      const [, indent, marker] = fence;
      const code = [];
      while (++i < lines.length && !closesFence(lines[i], marker)) code.push(lines[i].startsWith(indent) ? lines[i].slice(indent.length) : lines[i]);
      blocks.push({ code: code.join('\n') });
      open = null;
    } else if (line.trim() === '') {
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

function parseItem(line, index) {
  const match = ITEM.exec(line);
  if (!match) throw lineError(index, `${CODED_ITEM.exec(line)[1]} must start the line and look like "- **${CODED_ITEM.exec(line)[1]} Title** (...): text"`);
  const [, id, title, details = '', text] = match;
  const item = { id, title, text, lines: [], index };
  if (id[0] === 'S') return { ...item, kind: details.trim() };
  return { ...item, steps: details.split(/[\s,]+/).filter(Boolean) };
}

function checkItems(items) {
  const steps = new Set(items.filter((item) => item.kind !== undefined).map((item) => item.id));
  if (steps.size === 0) throw new Error('the plan has no steps such as "- [ ] **S1 Title** (kind): text"');
  const seen = new Set();
  for (const { id, index, steps: linked = [] } of items) {
    if (seen.has(id)) throw lineError(index, `${id} is used twice`);
    seen.add(id);
    const missing = linked.find((step) => !steps.has(step));
    if (missing) throw lineError(index, `${id} refers to ${missing}, which is not a step`);
  }
}

// Only the codes (D1, R1, S1) decide what an item is. Text outside the items is kept in its section.
function parsePlan(source) {
  const lines = source.replace(/^﻿/, '').split(/\r?\n/);
  const intro = { title: '', lines: [] };
  const sections = [intro];
  const items = [];
  let title = '';
  let item = null;
  let fence = null;

  lines.forEach((line, index) => {
    const section = sections.at(-1);
    const indented = /^\s/.test(line) || line === '';
    if (fence) {
      (item || section).lines.push(line);
      if (closesFence(line, fence.marker)) fence = null;
      return;
    }
    if (!indented) item = null;
    if (FENCE.test(line)) {
      fence = { marker: FENCE.exec(line)[2], index };
    } else if (/^# /.test(line) && !title) {
      title = line.slice(2).trim();
      return;
    } else if (/^##? /.test(line)) {
      sections.push({ title: line.replace(/^#+ /, '').trim(), lines: [] });
      return;
    } else if (section === intro && /^Status:/.test(line)) {
      return;
    } else if (CODED_ITEM.test(line)) {
      item = parseItem(line, index);
      items.push(item);
      if (item.kind !== undefined) section.hasSteps = true;
      return;
    } else if (CHECKBOX.test(line)) {
      section.uncodedCheckbox ??= index;
    }
    (item || section).lines.push(line);
  });

  if (fence) throw lineError(fence.index, 'this code block never closes');
  const uncoded = sections.find((section) => section.hasSteps && section.uncodedCheckbox !== undefined);
  if (uncoded) throw lineError(uncoded.uncodedCheckbox, 'this checkbox has no step code such as **S1 Title**');
  checkItems(items);

  const withCode = (letter) => items.filter(({ id }) => id[0] === letter).map(({ lines: body, index, ...rest }) => ({ ...rest, body: toBlocks(body) }));
  return {
    title: title || 'Plan',
    goal: toBlocks(intro.lines),
    decisions: withCode('D'),
    risks: withCode('R'),
    steps: withCode('S'),
    sections: sections.slice(1).map((section) => ({ title: section.title, body: toBlocks(section.lines) })).filter((section) => section.body.length > 0),
  };
}

// "<" is escaped because plan text such as </script> would end the data block.
function renderPage(plan) {
  const template = fs.readFileSync(path.join(__dirname, 'preview.html'), 'utf8');
  const data = JSON.stringify(plan).replaceAll('<', '\\u003c');
  return template.replace('__PLAN__', () => data);
}

module.exports = { parsePlan, renderPage };
