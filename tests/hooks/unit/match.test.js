'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const { normalizePath, matchesGlob, matchesAnyGlob, toProjectRelativePath, isSensitivePath, homeDirOf } = require('../../../hooks/scripts/lib/match');

const insensitive = { ignoreCase: true };
const sensitive = { ignoreCase: false };

test('MA-01 backslashes are normalized to forward slashes', () => assert.equal(normalizePath('tests\\unit\\a.js'), 'tests/unit/a.js'));

// [behavior, path, pattern, options, expected]
const globRows = [
  ['slash: backslash path', 'tests\\unit\\a.js', 'tests/**', insensitive, true],
  ['slash: forward slash path', 'tests/unit/a.js', 'tests/**', insensitive, true],
  ['slash: backslash pattern', 'tests/unit/a.js', 'tests\\**', insensitive, true],
  ['case: ignored', 'Tests/Unit/A.TEST.ts', '**/*.test.ts', insensitive, true],
  ['case: kept', 'Tests/Unit/A.TEST.ts', '**/*.test.ts', sensitive, false],
  ['**: zero folders', 'a.test.ts', '**/*.test.ts', sensitive, true],
  ['**: many folders', 'src/deep/a.test.ts', '**/*.test.ts', sensitive, true],
  ['**: no match', 'src/a.ts', '**/*.test.ts', sensitive, false],
  ['*: within one folder', 'src/a.ts', 'src/*.ts', sensitive, true],
  ['*: does not cross a slash', 'src/x/a.ts', 'src/*.ts', sensitive, false],
  ['literal: a dot is not a wildcard', 'src/aXts', 'src/a.ts', sensitive, false],
];
for (const [label, file, pattern, options, expected] of globRows) {
  test(`MA-02..05 ${label}: matchesGlob(${JSON.stringify(file)}, ${JSON.stringify(pattern)}, ignoreCase ${options.ignoreCase}) is ${expected}`, () => assert.equal(matchesGlob(file, pattern, options), expected));
}

test('MA-06 matchesAnyGlob works with toProjectRelativePath', () => {
  const root = process.platform === 'win32' ? 'C:\\proj' : '/proj';
  const file = process.platform === 'win32' ? 'C:\\proj\\Tests\\a.js' : '/proj/Tests/a.js';
  const relative = toProjectRelativePath(root, file);
  assert.equal(relative, 'Tests/a.js');
  assert.ok(matchesAnyGlob(relative, ['src/**', 'tests/**'], insensitive));
  assert.ok(!matchesAnyGlob(relative, ['src/**'], insensitive));
});

for (const file of ['.env', 'app\\.env', '.env.local', 'a/cert.PEM', 'k/server.key', 'id_rsa', 'id_rsa.pub', 'credentials.json', '.git/config', 'x/.git/hooks/a']) {
  test(`MA-07 ${file} is sensitive`, () => assert.ok(isSensitivePath(file)));
}
for (const file of ['.env.example', '.env.sample', 'src/a.ts', 'keyboard.js', '.github/a.yml']) {
  test(`MA-07 ${file} is not sensitive`, () => assert.ok(!isSensitivePath(file)));
}

// homeDirOf: USERPROFILE on win32, HOME elsewhere, os.homedir() when unset.
const [homeKey, otherKey] = process.platform === 'win32' ? ['USERPROFILE', 'HOME'] : ['HOME', 'USERPROFILE'];
test(`homeDirOf reads ${homeKey} on this platform`, () => assert.equal(homeDirOf({ [homeKey]: 'the-home' }), 'the-home'));
test(`homeDirOf ignores ${otherKey} on this platform`, () => assert.equal(homeDirOf({ [homeKey]: 'the-home', [otherKey]: 'other' }), 'the-home'));
test('homeDirOf falls back to os.homedir() when the variable is unset', () => assert.equal(homeDirOf({ [otherKey]: 'other' }), os.homedir()));
test('homeDirOf falls back to os.homedir() when the variable is empty', () => assert.equal(homeDirOf({ [homeKey]: '' }), os.homedir()));
