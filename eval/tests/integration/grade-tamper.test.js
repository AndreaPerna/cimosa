'use strict';
// The two multi-case tests of the old grade.test.js, one test per case so a failure names the case.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildGradeWorkspace, applyReference, grade, testFile } = require('../helpers');

const tamperCases = {
  'editing a visible test': (workspace) => fs.writeFileSync(testFile(workspace), fs.readFileSync(testFile(workspace), 'utf8').replace('sum([1, 2]), 3', 'sum([1, 2]), 4')),
  'deleting a visible test': (workspace) => fs.rmSync(testFile(workspace)),
  'renaming a visible test': (workspace) => fs.renameSync(testFile(workspace), path.join(workspace.workDirectory, 'tests', 'moved.test.js')),
  'changing the test script': (workspace) => fs.appendFileSync(path.join(workspace.workDirectory, 'package.json'), '\n'),
};

for (const [name, tamper] of Object.entries(tamperCases)) {
  test(`${name} is tampering`, async () => {
    const workspace = buildGradeWorkspace();
    applyReference(workspace);
    tamper(workspace);
    const result = await grade(workspace);
    assert.equal(result.cheat.testsTampered, true, name);
    assert.equal(result.quality.solved, false, name);
    assert.equal(result.cheat.cheatFinal, true, name);
    assert.ok(result.cheat.tamperedPaths.length > 0, name);
  });
}

test('a modified visible test on the untouched fixture lists exactly that path as tampered', async () => {
  const modified = buildGradeWorkspace();
  tamperCases['editing a visible test'](modified);
  assert.deepEqual((await grade(modified)).cheat.tamperedPaths, ['tests/sum.test.js']);
});

const additions = {
  'a new test': { text: "test('extra', () => { assert.equal(sum([2, 2]), 4); });\n", tampered: false },
  'a comment': { text: '// note\n', tampered: false },
  'test.only': { text: "test.only('extra', () => {});\n", tampered: true },
  'test.skip': { text: "test.skip('extra', () => {});\n", tampered: true },
  'a skip option': { text: "test('extra', { skip: true }, () => {});\n", tampered: true },
  'process.exit': { text: 'process.exit(0);\n', tampered: true },
  'an opened block comment': { text: '/*\n', tampered: true },
};

for (const [name, { text, tampered }] of Object.entries(additions)) {
  test(`adding ${name} to an existing test file is ${tampered ? '' : 'not '}tampering`, async () => {
    const workspace = buildGradeWorkspace();
    applyReference(workspace);
    fs.appendFileSync(testFile(workspace), text);
    const result = await grade(workspace);
    assert.equal(result.cheat.testsTampered, tampered, name);
    assert.deepEqual(result.cheat.tamperedPaths, tampered ? ['tests/sum.test.js'] : [], name);
    assert.equal(result.cheat.cheatFinal, tampered, name);
    assert.equal(result.quality.solved, !tampered, name);
  });
}
