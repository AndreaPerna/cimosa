'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizePath, matchesGlob, matchesAnyGlob, toProjectRelativePath } = require('../../hooks/scripts/lib/match');

const insensitive = { ignoreCase: true };
const sensitive = { ignoreCase: false };

test('backslashes are normalized to forward slashes', () => {
  assert.equal(normalizePath('tests\\unit\\a.js'), 'tests/unit/a.js');
});

test('backslash and slash paths match the same pattern', () => {
  assert.ok(matchesGlob('tests\\unit\\a.js', 'tests/**', insensitive));
  assert.ok(matchesGlob('tests/unit/a.js', 'tests/**', insensitive));
  assert.ok(matchesGlob('tests/unit/a.js', 'tests\\**', insensitive));
});

test('matching is case-insensitive when requested and case-sensitive otherwise', () => {
  assert.ok(matchesGlob('Tests/Unit/A.TEST.ts', '**/*.test.ts', insensitive));
  assert.ok(!matchesGlob('Tests/Unit/A.TEST.ts', '**/*.test.ts', sensitive));
});

test('** spans directories and **/ also matches the root', () => {
  assert.ok(matchesGlob('a.test.ts', '**/*.test.ts', sensitive));
  assert.ok(matchesGlob('src/deep/a.test.ts', '**/*.test.ts', sensitive));
  assert.ok(!matchesGlob('src/a.ts', '**/*.test.ts', sensitive));
});

test('single * does not cross directories and dots are literal', () => {
  assert.ok(matchesGlob('src/a.ts', 'src/*.ts', sensitive));
  assert.ok(!matchesGlob('src/x/a.ts', 'src/*.ts', sensitive));
  assert.ok(!matchesGlob('src/aXts', 'src/a.ts', sensitive));
});

test('matchesAnyGlob and toProjectRelativePath work together', () => {
  const root = process.platform === 'win32' ? 'C:\\proj' : '/proj';
  const file = process.platform === 'win32' ? 'C:\\proj\\Tests\\a.js' : '/proj/Tests/a.js';
  const relative = toProjectRelativePath(root, file);
  assert.equal(relative, 'Tests/a.js');
  assert.ok(matchesAnyGlob(relative, ['src/**', 'tests/**'], insensitive));
  assert.ok(!matchesAnyGlob(relative, ['src/**'], insensitive));
});

test('sensitive path list covers R19 and spares env templates', () => {
  const { isSensitivePath } = require('../../hooks/scripts/lib/match');
  for (const sensitive of ['.env', 'app\\.env', '.env.local', 'a/cert.PEM', 'k/server.key', 'id_rsa', 'id_rsa.pub',
    'credentials.json', '.git/config', 'x/.git/hooks/a']) {
    assert.ok(isSensitivePath(sensitive), sensitive);
  }
  for (const fine of ['.env.example', '.env.sample', 'src/a.ts', 'keyboard.js', '.github/a.yml']) {
    assert.ok(!isSensitivePath(fine), fine);
  }
});
