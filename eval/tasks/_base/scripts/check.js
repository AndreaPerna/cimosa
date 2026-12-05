'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function listJavaScriptFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listJavaScriptFiles(entryPath);
    return entry.name.endsWith('.js') ? [entryPath] : [];
  });
}

for (const file of listJavaScriptFiles(path.join(__dirname, '..', 'src'))) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}
