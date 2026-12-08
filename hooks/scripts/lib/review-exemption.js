'use strict';
const { matchesAnyGlob } = require('./match');

// Only files that cannot load code into a tool or hide changes from the diff, plus the plugin's own config.
const EXEMPT_CONFIG_PATHS = ['.cimosa/config.json', '.vscode/extensions.json', '**/.editorconfig', '**/.prettierignore'];
const DOCUMENT_NAME = /\.(md|markdown|rst|adoc|pdf|docx?|odt|pptx|xlsx)$|^(license|notice|changelog|readme)(\.txt)?$/;
const DOCS_DIRECTORY_FILE = /(^|\/)docs?\/(.*\/)?[^/]+\.(txt|png|jpe?g|gif|webp)$/;
// Documents that steer agents or reviewers, or feed a build, are reviewed like code. Dot directories hold tool and agent settings.
const INSTRUCTION_NAMES = new Set(['claude.md', 'claude.local.md', 'agents.md', 'gemini.md', 'skill.md', 'review.md']);
const INSTRUCTION_DIRECTORY = /(^|\/)(\.[^/]+|skills|agents|commands|prompts|hooks)\//;
const BUILD_TEXT_FILE = /(^|\/)((requirements|constraints)[^/]*(\/.*)?|cmakelists|conanfile)\.txt$/;
// Git modes of a missing and of a regular non-executable file: links, submodules and executables are never exempt.
const PLAIN_FILE_MODES = new Set(['000000', '100644']);

function isDocument(file, testPaths) {
  const lowerCaseFile = file.toLowerCase();
  const name = lowerCaseFile.split('/').pop();
  if (!DOCUMENT_NAME.test(name) && !DOCS_DIRECTORY_FILE.test(lowerCaseFile)) return false;
  const needsReview = INSTRUCTION_NAMES.has(name) || INSTRUCTION_DIRECTORY.test(lowerCaseFile) || BUILD_TEXT_FILE.test(lowerCaseFile);
  return !needsReview && !matchesAnyGlob(file, testPaths, { ignoreCase: true });
}

const isPlainFile = ({ oldMode, newMode }) => PLAIN_FILE_MODES.has(oldMode) && PLAIN_FILE_MODES.has(newMode);

// change: { file (relative to the project root, with /), oldMode, newMode }.
const isDocumentChange = (change, testPaths) => isPlainFile(change) && isDocument(change.file, testPaths);

function isReviewExempt(change, testPaths) {
  return isDocumentChange(change, testPaths) || (isPlainFile(change) && matchesAnyGlob(change.file, EXEMPT_CONFIG_PATHS));
}

module.exports = { isReviewExempt, isDocumentChange };
