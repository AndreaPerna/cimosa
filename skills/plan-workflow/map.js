'use strict';
// The "## Map" section of design.md to components and links, and their places in the drawing.
const { FENCE, toLines, closesFence, toBlocks } = require('./markdown');

const MAP_HEADING = /^## Map\s*$/;
const COMPONENT = /^[-*+] \*\*(C\d+) (.+?)\*\* \((new|changed|removed|same)(?:;([^)]*))?\): *(.*)$/;
const COMPONENT_CODE = /^[-*+] \*\*(C\d+) /;
const LINK = /^[-*+] (C\d+) -> (C\d+)(?: \((new|removed)\))?(?::(.*))?$/;
const INDENTED_ENTRY = /^\s+[-*+] (\*\*C\d+ |C\d+ -> C\d+)/;

// Sizes in the units of the drawing. The script cannot measure the font, so a character gets a generous width.
const TITLE_CHAR = 9;
const LABEL_CHAR = 7;
const MIN_WIDTH = 84;
// The space of a component: the sign is SIGN_UP above its middle, with title and status below the sign.
const SPACE_HEIGHT = 84;
const SIGN_UP = 22;
const LABEL_HEIGHT = 26;
// Beside the label on its stretch, for the arrowhead and the start of the bend.
const LABEL_SIDE = 18;
const ARROW_GAP = 7;
const CORNER = 14;
const MARGIN = 20;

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
      if (INDENTED_ENTRY.test(line)) throw lineError(index, 'a component or a link cannot be indented');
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

const round = (value) => Math.round(value * 10) / 10;

// Heights that differ by less than 6 are made equal, or a line looks crooked.
function levelHeights(heights) {
  const levels = new Map();
  let level = -Infinity;
  for (const height of [...heights].sort((a, b) => a - b)) {
    if (height - level >= 6) level = height;
    levels.set(height, level);
  }
  return (height) => levels.get(height);
}

// Turns the steps between two heights into a flat, a diagonal of 45 degrees (steeper if there is no room) and a flat.
function toVertices(stretches) {
  const vertices = [stretches[0]];
  for (const [x, y] of stretches.slice(1)) {
    const [fromX, fromY] = vertices.at(-1);
    if (y !== fromY) {
      const flat = (Math.max(0, Math.abs(x - fromX) - Math.abs(y - fromY)) / 2) * Math.sign(x - fromX);
      vertices.push([fromX + flat, fromY], [x - flat, y]);
    }
    vertices.push([x, y]);
  }
  const distinct = vertices.filter(([x, y], i) => i === 0 || Math.hypot(x - vertices[i - 1][0], y - vertices[i - 1][1]) > 0.5);
  return distinct.filter(([, y], i) => i === 0 || i === distinct.length - 1 || distinct[i - 1][1] !== y || distinct[i + 1][1] !== y);
}

function toPath(vertices) {
  const at = ([x, y]) => `${round(x)},${round(y)}`;
  let d = `M${at(vertices[0])}`;
  for (let i = 1; i < vertices.length - 1; i++) {
    const corner = vertices[i];
    const sides = [vertices[i - 1], vertices[i + 1]].map((side) => [side, Math.hypot(side[0] - corner[0], side[1] - corner[1])]);
    const radius = Math.min(CORNER, ...sides.map(([, length]) => length / 2));
    const [before, after] = sides.map(([side, length]) => at(corner.map((value, axis) => value + ((side[axis] - value) * radius) / length)));
    d += `L${before}Q${at(corner)} ${after}`;
  }
  return `${d}L${at(vertices.at(-1))}`;
}

// Adds to each component its sign (x, y) and reserved width, to each link its path, label and arrowhead.
// No path or label can cover a component or a label, by construction: dagre gives every component and label a column
// and its own height in it, a path crosses a whole column flat, and changes height only in the gap between columns.
async function placeMap({ components, links }) {
  const { graphlib, layout } = await import('./vendor/dagre.mjs');
  const graph = new graphlib.Graph();
  graph.setGraph({ rankdir: 'LR', nodesep: 26, edgesep: 26, ranksep: 52 });
  const reserved = new Map(components.map(({ id, title }) => [id, Math.max(MIN_WIDTH, title.length * TITLE_CHAR)]));
  // A bend starts CORNER before the end of its column, so each box is that much wider than its title on both sides.
  for (const [id, width] of reserved) graph.setNode(id, { width: width + 2 * CORNER, height: SPACE_HEIGHT });
  for (const { from, to, label } of links) graph.setEdge(from, to, { width: label.length * LABEL_CHAR + 2 * LABEL_SIDE, height: LABEL_HEIGHT, labelpos: 'c' });
  layout(graph);

  const nodes = new Map(components.map(({ id }) => [id, graph.node(id)]));
  const edges = links.map(({ from, to }) => graph.edge(from, to));
  // The first and last points of dagre are on the border of a box: the path starts and ends at the sign instead.
  const inner = edges.map(({ points }) => points.slice(1, -1));
  const level = levelHeights([...[...nodes.values()].map(({ y }) => y), ...inner.flat().map(({ y }) => y), ...edges.map(({ y }) => y)]);

  const columns = new Map();
  const halfColumn = (x) => columns.get(Math.round(x)) ?? 0;
  for (const { x, width } of [...nodes.values(), ...edges]) columns.set(Math.round(x), Math.max(halfColumn(x), width / 2));

  const xs = [];
  const ys = [];
  const see = (x, y) => {
    xs.push(x);
    ys.push(y);
  };

  const placedComponents = components.map((component) => {
    const { x, y } = nodes.get(component.id);
    const width = reserved.get(component.id);
    const sign = { x: round(x), y: round(level(y) - SIGN_UP), width };
    see(sign.x - width / 2, sign.y + SIGN_UP - SPACE_HEIGHT / 2);
    see(sign.x + width / 2, sign.y + SIGN_UP + SPACE_HEIGHT / 2);
    return { ...component, ...sign };
  });

  const placedLinks = links.map((link, i) => {
    const from = nodes.get(link.from);
    const to = nodes.get(link.to);
    const side = Math.sign(to.x - from.x);
    const across = (x, y) => [
      [x - side * halfColumn(x), y],
      [x + side * halfColumn(x), y],
    ];
    const [start, end] = [from, to].map(({ x, y }) => [x, level(y) - SIGN_UP]);
    const vertices = toVertices([start, across(...start)[1], ...inner[i].flatMap(({ x, y }) => across(x, level(y) - SIGN_UP)), across(...end)[0], end]);
    for (const vertex of vertices) see(...vertex);

    const width = link.label.length * LABEL_CHAR;
    const line = level(edges[i].y) - SIGN_UP;
    const labelAt = { x: round(edges[i].x), y: round(line - 10), width };
    see(labelAt.x, line - LABEL_HEIGHT);
    const arrow = { x: round(edges[i].x + side * (width / 2 + ARROW_GAP)), y: round(line), direction: side > 0 ? 'right' : 'left' };
    return { ...link, d: toPath(vertices), labelAt, arrow };
  });

  const left = Math.floor(Math.min(...xs)) - MARGIN;
  const top = Math.floor(Math.min(...ys)) - MARGIN;
  const area = { x: left, y: top, width: Math.ceil(Math.max(...xs)) + MARGIN - left, height: Math.ceil(Math.max(...ys)) + MARGIN - top };
  return { components: placedComponents, links: placedLinks, area };
}

module.exports = { parseMap, placeMap, levelHeights };
