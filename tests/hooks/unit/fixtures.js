'use strict';
// Temp dirs for unit tests: no spawned processes, no git. Removed at process exit.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// The cleanup duplicates helpers.js on purpose: a unit test must not load it, because it spawns processes.
const tempDirs = [];
process.on('exit', () => {
  for (const dir of tempDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // a locked temp dir must not fail the run
    }
  }
});

function makeTempDirectory(prefix = 'cimosa-unit-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

// config: an object, a raw string, or undefined for no config file. files: relative path -> content.
function makeProject(config, files = {}) {
  const root = makeTempDirectory();
  if (config !== undefined) {
    fs.mkdirSync(path.join(root, '.cimosa'));
    fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), typeof config === 'string' ? config : JSON.stringify(config));
  }
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
  return root;
}

module.exports = { makeTempDirectory, makeProject };
