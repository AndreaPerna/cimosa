'use strict';
// lib/state.js diff snapshots against real git: what the diff shows and hides. Each test has its own repository because it changes files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const state = require('../../../hooks/scripts/lib/state');
const { makeTempDir, git, commitAll, makeProject } = require('../helpers');

const makeRepository = () => makeProject({ repo: true });

test('ST-12 a file with more than 2000 changed lines is listed with its counts instead of its hunks', () => {
  const root = makeRepository();
  // Without a trailing newline the first line changes too: the listing counts one deleted line.
  fs.writeFileSync(path.join(root, 'a.txt'), 'a');
  commitAll(root, 'no trailing newline');
  fs.appendFileSync(path.join(root, 'a.txt'), 'TRACKED-LINE\n'.repeat(2001));
  fs.writeFileSync(path.join(root, 'big.txt'), 'UNTRACKED-LINE\n'.repeat(2001));
  fs.writeFileSync(path.join(root, 'small.txt'), 'small\n');
  const { text } = state.getDiffSnapshot(root, null);
  assert.doesNotMatch(text, /TRACKED-LINE|UNTRACKED-LINE/);
  assert.match(text, /a\.txt: \+2001 -1 .*working tree/);
  assert.match(text, /big\.txt: \+2001 -0 .*working tree/);
  assert.match(text, /untracked: small\.txt\nsmall\n/);
});

test('ST-16 sensitive files never appear in the diff; the count of changed sensitive files does', () => {
  const root = makeRepository();
  fs.writeFileSync(path.join(root, '.env'), 'SECRET=tracked');
  git(root, 'add', '-f', '.env');
  commitAll(root, 'env');
  fs.writeFileSync(path.join(root, '.env'), 'SECRET=modified-value');
  fs.writeFileSync(path.join(root, 'server.key'), 'PRIVATE-KEY-DATA');
  fs.writeFileSync(path.join(root, 'visible.txt'), 'ok');
  const { text } = state.getDiffSnapshot(root, null);
  assert.ok(!/modified-value|PRIVATE-KEY-DATA|server\.key|\.env/.test(text));
  assert.match(text, /visible\.txt/);
  assert.match(text, /2 sensitive files changed/);
});

test('ST-22 the diff shows where an untracked link points, never what is behind it', (context) => {
  const root = makeRepository();
  const outside = makeTempDir();
  fs.writeFileSync(path.join(outside, 'private.txt'), 'OUTSIDE-CONTENT');
  fs.writeFileSync(path.join(root, '.env'), 'SECRET-CONTENT');
  fs.symlinkSync(outside, path.join(root, 'linked'), 'junction');
  assert.doesNotMatch(state.getDiffSnapshot(root, null).text, /OUTSIDE-CONTENT|SECRET-CONTENT/);
  try {
    fs.symlinkSync('.env', path.join(root, 'notes.txt'));
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    context.skip('file symlinks need a privilege on this machine');
    return;
  }
  const { text } = state.getDiffSnapshot(root, null);
  assert.match(text, /untracked: notes\.txt\nlink to \.env\n/);
  assert.doesNotMatch(text, /SECRET-CONTENT/);
});

test('ST-23 untracked names with leading spaces are read as they are and start on their own line', () => {
  const root = makeRepository();
  fs.appendFileSync(path.join(root, 'a.txt'), 'more');
  fs.writeFileSync(path.join(root, ' spaced.txt'), 'SPACED-CONTENT');
  const snapshot = state.getDiffSnapshot(root, null);
  assert.ok(snapshot.isReliable);
  assert.match(snapshot.text, /^untracked:  spaced\.txt\nSPACED-CONTENT$/m);
});

// Each kind changes alone: the other one cannot be what moves the hash.
const invisibleChanges = {
  binary: { file: 'image.bin', content: (step) => Buffer.from([0xff, step, 0xfe, 0x80 + step]), shown: /Binary files .* differ/ },
  sensitive: { file: '.env', content: (step) => `VALUE=${step}`, shown: /1 sensitive files changed/ },
};
for (const [kind, { file, content, shown }] of Object.entries(invisibleChanges)) {
  test(`ST-25 the diff hash changes when a ${kind} file changes alone, although the diff text does not show it`, () => {
    const root = makeRepository();
    fs.writeFileSync(path.join(root, file), content(0));
    git(root, 'add', '-f', file);
    commitAll(root, kind);
    const snapshots = [1, 2].map((step) => {
      fs.writeFileSync(path.join(root, file), content(step));
      return state.getDiffSnapshot(root, null);
    });
    assert.match(snapshots[1].text, shown);
    assert.doesNotMatch(snapshots[1].text, /VALUE=/);
    assert.notEqual(snapshots[0].hash, snapshots[1].hash);
    assert.equal(snapshots[0].isEmpty, false);
  });
}

test('ST-26 a diff that git cannot compute is reported as failed, not as empty', () => {
  const root = makeRepository();
  fs.appendFileSync(path.join(root, 'a.txt'), 'edit\n');
  git(root, 'config', 'diff.algorithm', 'bogus');
  const failed = state.getDiffSnapshot(root, null);
  assert.ok(failed.isFailed && !failed.isEmpty && !failed.isReliable);
  assert.match(failed.warning, /git cannot compute the diff/);
  git(root, 'config', '--unset', 'diff.algorithm');
  const recovered = state.getDiffSnapshot(root, null);
  assert.ok(!recovered.isFailed && recovered.isReliable);
  assert.notEqual(recovered.hash, failed.hash);
});
