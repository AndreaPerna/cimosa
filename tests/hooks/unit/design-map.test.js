'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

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
