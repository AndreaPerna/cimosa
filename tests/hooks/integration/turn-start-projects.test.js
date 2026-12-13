'use strict';
// A session that works in several directories or projects: the turn is checked where it changed code. Real git, in process (stub runner).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makeTempDir, makeStopProject, makeScoper, stubExecute } = require('../helpers');

const { scope } = makeScoper(makeStopProject());

test('TS-13 moving to another directory does not leave the project of the turn unchecked', async () => {
  const s = scope();
  const elsewhere = makeTempDir();
  s.prompt();
  s.write('a.txt');
  const output = await s.stop({ cwd: elsewhere });
  assert.equal(output.decision, 'block');
  assert.ok(output.reason.includes(path.basename(s.root)));
  assert.equal(s.runner.calls.length, 2);
  s.passReview();
  assert.equal(await s.stop({ cwd: elsewhere }), null);

  s.prompt({ cwd: elsewhere });
  s.write('b.js');
  assert.equal((await s.stop({ cwd: elsewhere })).decision, 'block');
  assert.equal(s.runner.calls.length, 4);
});

test('TS-14 a project entered during the turn is checked too, and a removed one is ignored', async () => {
  const env = { CLAUDE_PLUGIN_DATA: makeTempDir() };
  const first = scope(makeStopProject(), { env, runner: stubExecute() });
  // Every run of the stop goes through one dispatcher keyed by the project the check runs in, so a call to the wrong project would be counted there.
  const own = stubExecute();
  const dispatcher = { calls: own.calls, execute: (command, options) => (options.cwd === first.root ? first.runner : own).execute(command, options) };
  const second = scope(makeStopProject(), { env, runner: dispatcher });
  first.prompt();
  second.write('a.txt');
  assert.equal((await second.stop()).decision, 'block');
  assert.deepEqual([first.runner.calls.length, own.calls.length], [0, 2], 'only the project that changed ran its checks');
  fs.rmSync(first.root, { recursive: true, force: true });
  second.passReview();
  assert.equal(await second.stop(), null);
});
