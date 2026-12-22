'use strict';
// The "## Map" section of design.md to components and links.
const { FENCE, toLines, closesFence, toBlocks } = require('./markdown');

const MAP_HEADING = /^## Map\s*$/;
const COMPONENT = /^[-*+] \*\*(C\d+) (.+?)\*\* \((new|changed|removed|same)(?:;([^)]*))?\): *(.*)$/;
const COMPONENT_CODE = /^[-*+] \*\*(C\d+) /;
const LINK = /^[-*+] (C\d+) -> (C\d+)(?: \((new|removed)\))?(?::(.*))?$/;

const lineError = (index, message) => new Error(`design.md line ${index + 1}: ${message}`);

// The heading line and the parsed entries of the section; heading is undefined without one.
function readSection(source) {
  const lines = toLines(source);
  const components = [];
  const links = [];
  let heading;
  let inMap = false;
  let item = null;
  let fence = null;

  function readLine(line, index) {
    // Blank lines and the inside of a code block belong to the component above, if there is one.
    if (fence || line.trim() === '') return item?.lines?.push(line);
    if (/^\s/.test(line)) {
      if (!item) throw lineError(index, 'this line is not a component, a link or a detail of a component');
      if (!item.lines) throw lineError(index, 'a link has no detail lines');
      return item.lines.push(line);
    }
    const component = COMPONENT.exec(line);
    const link = LINK.exec(line.trimEnd());
    if (component) {
      const [, id, title, status, steps = '', text] = component;
      item = { id, title, status, steps: steps.split(/[\s,]+/).filter(Boolean), text, lines: [], index };
      components.push(item);
    } else if (link) {
      const [, from, to, marker, label = ''] = link;
      item = { from, to, marker, label: label.trim(), index };
      links.push(item);
    } else {
      const id = COMPONENT_CODE.exec(line)?.[1];
      if (id) throw lineError(index, `${id} must look like "- **${id} Title** (status; S1): text", where status is new, changed, removed or same`);
      throw lineError(index, 'this line is not a component, a link or a detail of a component');
    }
  }

  lines.forEach((line, index) => {
    if (!fence && /^##? /.test(line)) {
      inMap = MAP_HEADING.test(line);
      item = null;
      if (!inMap) return;
      if (heading !== undefined) throw lineError(index, 'there is a second "## Map" section');
      heading = index;
      return;
    }
    if (inMap) readLine(line, index);
    if (fence) {
      if (closesFence(line, fence.marker)) fence = null;
    } else if (FENCE.test(line)) {
      fence = { marker: FENCE.exec(line)[2], index };
    }
  });

  // An open code block would silently hide the map, or the rest of it.
  if (fence && lines.some((line) => MAP_HEADING.test(line))) throw lineError(fence.index, 'this code block never closes');
  return { heading, components, links };
}

function checkComponents(components, stepIds) {
  const byId = new Map();
  for (const component of components) {
    const { id, title, status, steps, index } = component;
    if (byId.has(id)) throw lineError(index, `${id} is used twice`);
    byId.set(id, component);
    if (byId.size > 15) throw lineError(index, 'the map has more than 15 components');
    if (title.length > 30) throw lineError(index, `the title of ${id} is longer than 30 characters`);
    const missing = steps.find((step) => !stepIds.includes(step));
    if (missing) throw lineError(index, `${id} refers to ${missing}, which is not a step`);
    if (status === 'same' && steps.length > 0) throw lineError(index, `${id} is same and has a step`);
    if (status !== 'same' && steps.length === 0) throw lineError(index, `${id} is ${status} and has no step`);
  }
  return byId;
}

function resolveLinks(links, components) {
  const seen = new Set();
  return links.map(({ from, to, marker, label, index }) => {
    const name = `${from} -> ${to}`;
    if (from === to) throw lineError(index, `${name} links a component to itself`);
    const missing = [from, to].find((id) => !components.has(id));
    if (missing) throw lineError(index, `${name} points to ${missing}, which is not a component`);
    if (seen.has(name)) throw lineError(index, `${name} is written twice`);
    seen.add(name);
    if (seen.size > 30) throw lineError(index, 'the map has more than 30 links');
    if (label.length > 40) throw lineError(index, `the label of ${name} is longer than 40 characters`);
    const ends = [components.get(from).status, components.get(to).status];
    const derived = ['new', 'removed'].filter((status) => ends.includes(status));
    if (derived.length === 2) throw lineError(index, `${name} joins a new and a removed component`);
    if (marker && derived[0] && marker !== derived[0]) throw lineError(index, `${name} is marked ${marker}, but one of its ends is ${derived[0]}`);
    return { from, to, status: derived[0] ?? marker ?? 'same', label };
  });
}

// null without a section; throws an error that names the wrong line of design.md.
function parseMap(source, stepIds) {
  const { heading, components, links } = readSection(source);
  if (heading === undefined) return null;
  if (components.length === 0) throw lineError(heading, 'the map has no components');
  const byId = checkComponents(components, stepIds);
  return {
    components: components.map(({ lines, index, ...rest }) => ({ ...rest, body: toBlocks(lines) })),
    links: resolveLinks(links, byId),
  };
}

module.exports = { parseMap };
