'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { normalizePath, isSensitivePath } = require('./match');
const { isReviewExempt, isDocumentChange } = require('./review-exemption');

const MISSING_DATA_DIR_WARNING =
  'CLAUDE_PLUGIN_DATA is not set: state-dependent rules (review gate, stop skip) are disabled';
// shortcut: SHA-1 empty tree; SHA-256 repositories would need their own constant.
const EMPTY_TREE_SHA = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const BASE_SHA_FILE = 'base-sha';
const BASE_SHA_PATTERN = /^[0-9a-f]{40,64}$/;

function canonicalPath(directory) {
  let resolved = path.resolve(directory);
  try {
    resolved = fs.realpathSync.native(resolved);
  } catch {
    // keep the resolved path for directories that do not exist
  }
  const normalized = normalizePath(resolved);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

// Same key for `D:\work\Cimosa` (hook cwd) and `D:/work/cimosa` (git toplevel).
function getProjectKey(projectRoot) {
  return crypto.createHash('sha256').update(canonicalPath(projectRoot)).digest('hex');
}

// Returns { dir: null, warning } when state is unavailable, so callers can skip state rules.
function resolveStateDir(projectRoot, env = process.env) {
  const dataDir = env.CLAUDE_PLUGIN_DATA;
  if (!dataDir) return { dir: null, warning: MISSING_DATA_DIR_WARNING };
  return { dir: path.join(dataDir, 'state', getProjectKey(projectRoot)), warning: null };
}

const getDiffsDir = (stateDir) => path.join(stateDir, 'diffs');
const getDiffFilePath = (stateDir, diffHash) => path.join(getDiffsDir(stateDir), `${diffHash}.diff`);

// Windows looks for programs in the current directory first, unless this variable is set: a git.exe in the project must not run.
// It is set only for the launch, because the configured commands may rely on the default.
function withoutCurrentDirectoryPrograms(launch) {
  const name = 'NoDefaultCurrentDirectoryInExePath';
  const previous = process.env[name];
  process.env[name] = '1';
  try {
    return launch();
  } finally {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  }
}

function runGit(workingDirectory, args) {
  try {
    const output = withoutCurrentDirectoryPrograms(() => execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
      cwd: workingDirectory,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 15000,
      maxBuffer: 256 * 1024 * 1024,
    }));
    return args.includes('-z') ? output : output.trim();
  } catch {
    return null;
  }
}

// Git always runs in the hook input cwd, never in the plugin directory.
function getGitState(workingDirectory) {
  if (!fs.existsSync(workingDirectory)) return { isRepository: false, root: null, hasCommits: false };
  const root = runGit(workingDirectory, ['rev-parse', '--show-toplevel']);
  if (!root) return { isRepository: false, root: null, hasCommits: false };
  const hasCommits = runGit(root, ['rev-parse', '--verify', '--quiet', 'HEAD']) !== null;
  return { isRepository: true, root: path.normalize(root), hasCommits };
}

function getProjectRoot(workingDirectory) {
  return getGitState(workingDirectory).root || path.resolve(workingDirectory);
}

function splitNulList(output) {
  return output ? output.split('\0').filter(Boolean) : [];
}

function diffHash(diffText) {
  return crypto.createHash('sha256').update(diffText).digest('hex');
}

function getHeadSha(root) {
  return runGit(root, ['rev-parse', '--verify', '--quiet', 'HEAD']);
}

function isReachableObject(root, sha) {
  return sha === EMPTY_TREE_SHA || runGit(root, ['cat-file', '-e', sha]) !== null;
}

const readUntrackedNames = (root) => runGit(root, ['ls-files', '--others', '--exclude-standard', '-z']);
const resolveDiffBase = (root, baseSha) => baseSha || getHeadSha(root) || EMPTY_TREE_SHA;

const NO_FILE_MODE = '000000';

function readUntrackedMode(root, file) {
  const stats = fs.lstatSync(path.join(root, file));
  if (stats.isSymbolicLink()) return '120000';
  if (stats.isDirectory()) return '160000';
  return process.platform !== 'win32' && stats.mode & 0o100 ? '100755' : '100644';
}

// Every change in the scope of the diff snapshot, sensitive files included; null when git cannot list them.
function listChanges(root, base) {
  const tracked = runGit(root, ['diff', '--raw', '-z', '--no-abbrev', '--no-renames', base]);
  const untracked = readUntrackedNames(root);
  if (tracked === null || untracked === null) return null;
  const changes = splitNulList(untracked).map((file) => ({ file, oldMode: NO_FILE_MODE, newMode: readUntrackedMode(root, file), oldSha: null }));
  const fields = splitNulList(tracked);
  for (let index = 0; index < fields.length; index += 2) {
    const [oldMode, newMode, oldSha] = fields[index].slice(1).split(' ');
    changes.push({ file: fields[index + 1], oldMode, newMode, oldSha: oldMode === NO_FILE_MODE ? null : oldSha });
  }
  return changes;
}

// Reads the files itself: git status and git diff would run the filters and programs set in the configuration of the nested repository.
function readNestedRepositoryId(directory) {
  const names = runGit(directory, ['ls-files', '--cached', '--others', '--exclude-standard', '-z']);
  if (names === null) throw new Error(`cannot list the files of ${directory}`);
  const files = [...new Set(splitNulList(names))].sort().map((file) => {
    const isPresent = fs.lstatSync(path.join(directory, file), { throwIfNoEntry: false }) !== undefined;
    return [file, isPresent ? readContentId(directory, { file }) : null];
  });
  return [getHeadSha(directory), files];
}

function readContentId(root, { file, newMode }) {
  if (newMode === NO_FILE_MODE) return null;
  const absolute = path.join(root, file);
  const stats = fs.lstatSync(absolute);
  if (stats.isSymbolicLink()) return fs.readlinkSync(absolute);
  if (stats.isDirectory()) return readNestedRepositoryId(absolute);
  return diffHash(fs.readFileSync(absolute));
}

const listChangedNames = (root, ...revisions) => {
  const names = runGit(root, ['diff', '--name-only', '-z', '--no-renames', ...revisions]);
  return names === null ? null : splitNulList(names);
};

// A link is shown by its target; a file that a linked directory places elsewhere, or that is sensitive there, is not read.
function readUntrackedText(root, file) {
  const absolute = path.join(root, file);
  if (fs.lstatSync(absolute).isSymbolicLink()) return `link to ${normalizePath(fs.readlinkSync(absolute))}`;
  const realFile = path.relative(fs.realpathSync.native(root), fs.realpathSync.native(absolute));
  if (path.isAbsolute(realFile) || /^\.\.([\\/]|$)/.test(realFile) || isSensitivePath(realFile)) return '(reached through a link: content not shown)';
  return fs.readFileSync(absolute, 'utf8');
}

const LARGE_FILE_LINES = 2000;
const largeFileLine = (file, added, deleted) => `${file}: +${added} -${deleted} (over ${LARGE_FILE_LINES} changed lines: hunks not shown, read the file in the working tree in parts)\n`;

function getUntrackedSection(root, files) {
  return [...files].sort()
    .map((file) => {
      try {
        const text = readUntrackedText(root, file);
        const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
        if (lines > LARGE_FILE_LINES) return largeFileLine(file, lines, 0);
        return `untracked: ${file}\n${text}\n`;
      } catch {
        return `untracked: ${file}\n`;
      }
    })
    .join('');
}

// The text of the changes for the reviewers, with R19 files only counted; null when git cannot compute it.
function getDiffText(root, base) {
  const trackedNames = listChangedNames(root, base);
  const untrackedOutput = readUntrackedNames(root);
  if (trackedNames === null || untrackedOutput === null) return null;
  const untrackedNames = splitNulList(untrackedOutput);
  const numstat = runGit(root, ['diff', '--numstat', '-z', '--no-renames', base]);
  if (numstat === null) return null;
  const large = splitNulList(numstat)
    .map((record) => record.split('\t'))
    .filter(([added, deleted, file]) => Number(added) + Number(deleted) > LARGE_FILE_LINES && !isSensitivePath(file));
  const excludes = [...trackedNames.filter(isSensitivePath), ...large.map(([, , file]) => file)].map((file) => `:(exclude,literal)${file}`);
  const largeNote = large.map(([added, deleted, file]) => largeFileLine(file, added, deleted)).join('');
  const trackedDiff = runGit(root, ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--submodule=short', '--no-renames', base, '--', '.', ...excludes]);
  if (trackedDiff === null) return null;
  const hiddenCount = [...trackedNames, ...untrackedNames].filter(isSensitivePath).length;
  const hiddenNote = hiddenCount > 0 ? `\n${hiddenCount} sensitive files changed (names and content not shown)\n` : '';
  return (trackedDiff && `${trackedDiff}
`) + largeNote + getUntrackedSection(root, untrackedNames.filter((file) => !isSensitivePath(file))) + hiddenNote;
}

const buildUnreliableSnapshot = (text, key, warning, isFailed = false) => ({ text, hash: diffHash(key), isEmpty: false, isReliable: false, isFailed, warning });

// The diff is taken against baseSha (not HEAD) plus untracked files.
// A missing baseSha falls back to HEAD, or to the empty tree when there are no commits.
// The hash covers the content of every changed file: the text leaves out sensitive files and cannot show binary ones.
function getDiffSnapshot(root, baseSha) {
  const base = resolveDiffBase(root, baseSha);
  if (!isReachableObject(root, base)) return buildUnreliableSnapshot('', `unreachable:${base}`, `baseSha ${base} is unreachable: the diff is treated as non-empty`);
  const text = getDiffText(root, base);
  if (text === null) return buildUnreliableSnapshot('', `failed:${base}`, 'git cannot compute the diff', true);
  const ids = listChangeIds(root, base, [], () => false);
  if (!ids) return buildUnreliableSnapshot(text, `unlisted:${text}`, 'some changed files cannot be read: the diff is treated as not validated');
  return { text, hash: diffHash(`all:${ids.join('\n')}`), isEmpty: ids.length === 0, isReliable: true, isFailed: false, warning: null };
}

// Diff against baseSha. When baseSha is lost (missing or unreachable) it falls back to HEAD, which hides the commits made since.
function takeDiffSnapshot(root, stateDir) {
  const baseSha = readBaseSha(stateDir);
  const snapshot = getDiffSnapshot(root, baseSha);
  if (!baseSha) return { snapshot, isBaseLost: true, warning: 'baseSha is missing: the diff is taken against HEAD' };
  if (isReachableObject(root, baseSha)) return { snapshot, isBaseLost: false, warning: snapshot.warning };
  return { snapshot: getDiffSnapshot(root, null), isBaseLost: true, warning: snapshot.warning };
}

const MAIN_BRANCH_REFS = ['refs/remotes/origin/HEAD', 'refs/remotes/origin/main', 'refs/remotes/origin/master', 'refs/heads/main', 'refs/heads/master'];

// The work since the main branch, for a review at the lite level: baseSha only advances in full.
function takeBranchSnapshot(root) {
  for (const ref of MAIN_BRANCH_REFS) {
    const base = runGit(root, ['merge-base', ref, 'HEAD']);
    if (base) return getDiffSnapshot(root, base);
  }
  return getDiffSnapshot(root, null);
}

function listChangeIds(root, base, testPaths, isExempt) {
  if (!isReachableObject(root, base)) return null;
  try {
    const changes = listChanges(root, base);
    return changes && changes.filter((change) => !isExempt(change, testPaths)).map((change) => JSON.stringify([change, readContentId(root, change)])).sort();
  } catch {
    return null;
  }
}

// The key of a review: the non-exempt changes against baseSha, the same whether or not they are committed.
// When they cannot be listed nothing is exempt and the key falls back to the whole diff.
function getReviewSnapshot(root, stateDir, testPaths) {
  const baseSha = readBaseSha(stateDir);
  const ids = listChangeIds(root, resolveDiffBase(root, baseSha), testPaths, isReviewExempt);
  if (ids) return { hash: diffHash(`review:${ids.join('\n')}`), isEmpty: ids.length === 0 };
  return { hash: diffHash(`unlisted:${baseSha}:${takeDiffSnapshot(root, stateDir).snapshot.hash}`), isEmpty: false };
}

// Every change against baseSha except documents, the same whether or not it is committed; null when it cannot be told.
function getCodeSnapshot(root, stateDir, testPaths) {
  const baseSha = readBaseSha(stateDir);
  const ids = baseSha && listChangeIds(root, baseSha, testPaths, isDocumentChange);
  return ids ? { hash: diffHash(`code:${ids.join('\n')}`), isEmpty: ids.length === 0 } : null;
}

function readJsonOrNull(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// Readers never see a half-written file: write to a temp name, then rename.
function writeFileAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporaryFile = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(temporaryFile, content);
  fs.renameSync(temporaryFile, file);
}

function readBaseSha(stateDir) {
  try {
    const stored = fs.readFileSync(path.join(stateDir, BASE_SHA_FILE), 'utf8').trim();
    return BASE_SHA_PATTERN.test(stored) ? stored : null;
  } catch {
    return null;
  }
}

function writeBaseSha(stateDir, sha) {
  writeFileAtomic(path.join(stateDir, BASE_SHA_FILE), sha);
}

// One file per (hash, agent type): no shared read-modify-write.
function getVerdictFilePath(stateDir, diffHashValue, agentType) {
  return path.join(stateDir, 'verdicts', diffHashValue, `${agentType.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);
}

function writeVerdict(stateDir, diffHashValue, agentType, verdict) {
  writeFileAtomic(getVerdictFilePath(stateDir, diffHashValue, agentType), JSON.stringify(verdict));
}

function readVerdict(stateDir, diffHashValue, agentType) {
  return readJsonOrNull(getVerdictFilePath(stateDir, diffHashValue, agentType));
}

// Content is addressed by hash, so an existing file is never overwritten.
function writeDiffFileIfAbsent(stateDir, diffHashValue, diffText) {
  const file = getDiffFilePath(stateDir, diffHashValue);
  if (!fs.existsSync(file)) writeFileAtomic(file, diffText);
  return file;
}

// Hash-keyed marker files: presence means "yes", content is irrelevant.
const getMarkerPath = (stateDir, kind, diffHashValue) => path.join(stateDir, kind, diffHashValue);
const hasMarker = (stateDir, kind, diffHashValue) => fs.existsSync(getMarkerPath(stateDir, kind, diffHashValue));
const writeMarker = (stateDir, kind, diffHashValue) => writeFileAtomic(getMarkerPath(stateDir, kind, diffHashValue), '');

const markDiffValidated = (stateDir, diffHashValue) => writeMarker(stateDir, 'validated', diffHashValue);
const isDiffValidated = (stateDir, diffHashValue) => hasMarker(stateDir, 'validated', diffHashValue);
const markReviewed = (stateDir, reviewHash) => writeMarker(stateDir, 'reviewed', reviewHash);
const isReviewed = (stateDir, reviewHash) => hasMarker(stateDir, 'reviewed', reviewHash);
const markChecksGreen = (stateDir, diffHashValue) => writeMarker(stateDir, 'green', diffHashValue);
const areChecksGreen = (stateDir, diffHashValue) => hasMarker(stateDir, 'green', diffHashValue);

function readEscapedHash(stateDir) {
  try {
    return fs.readFileSync(path.join(stateDir, 'escaped-hash'), 'utf8').trim() || null;
  } catch {
    return null;
  }
}

function writeEscapedHash(stateDir, diffHashValue) {
  writeFileAtomic(path.join(stateDir, 'escaped-hash'), diffHashValue);
}

// One file per agent_id, so concurrent agents never share a write.
const getAgentRecordPath = (stateDir, agentId) => path.join(stateDir, 'agents', `${agentId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);

function writeAgentHash(stateDir, agentId, diffHashValue) {
  writeFileAtomic(getAgentRecordPath(stateDir, agentId), JSON.stringify({ hash: diffHashValue }));
}

function readAgentHash(stateDir, agentId) {
  const record = readJsonOrNull(getAgentRecordPath(stateDir, agentId));
  return record && typeof record.hash === 'string' ? record.hash : null;
}

// One file per session: { hash of the code snapshot (null when unknown), isOpen }.
const getTurnPath = (stateDir, sessionId) => path.join(stateDir, 'turns', `${sessionId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);
const readTurn = (stateDir, sessionId) => readJsonOrNull(getTurnPath(stateDir, sessionId));
const writeTurn = (stateDir, sessionId, turn) => writeFileAtomic(getTurnPath(stateDir, sessionId), JSON.stringify(turn));

// The projects at the full level where the session received a prompt: changing directory must not leave them unchecked.
const getSessionPath = (sessionId, env = process.env) => path.join(env.CLAUDE_PLUGIN_DATA, 'state', 'sessions', `${sessionId.replace(/[^A-Za-z0-9_-]/g, '_')}.json`);

function readSessionRoots(sessionId, env = process.env) {
  if (!sessionId || !env.CLAUDE_PLUGIN_DATA) return [];
  const roots = readJsonOrNull(getSessionPath(sessionId, env));
  return Array.isArray(roots) ? roots.filter((root) => typeof root === 'string' && fs.existsSync(root)) : [];
}

function listSessionRoots(sessionId, currentRoot, env = process.env) {
  const otherRoots = readSessionRoots(sessionId, env).filter((root) => getProjectKey(root) !== getProjectKey(currentRoot));
  return [...otherRoots, currentRoot];
}

function rememberSessionRoot(sessionId, root, env = process.env) {
  if (env.CLAUDE_PLUGIN_DATA) writeFileAtomic(getSessionPath(sessionId, env), JSON.stringify(listSessionRoots(sessionId, root, env)));
}

// Exclusive creation: true only for the caller that created the marker, so a round is counted once per hash.
function claimFailedRound(stateDir, diffHashValue) {
  const marker = getMarkerPath(stateDir, 'rounds', diffHashValue);
  fs.mkdirSync(path.dirname(marker), { recursive: true });
  try {
    fs.writeFileSync(marker, '', { flag: 'wx' });
    return true;
  } catch {
    return false;
  }
}

const FAILED_ROUNDS_FILE = 'failed-rounds';

function readFailedRounds(stateDir) {
  const count = Number.parseInt(readFileOrEmpty(path.join(stateDir, FAILED_ROUNDS_FILE)), 10);
  return count > 0 ? count : 0;
}

const writeFailedRounds = (stateDir, count) => writeFileAtomic(path.join(stateDir, FAILED_ROUNDS_FILE), String(count));

const LAST_STOP_BLOCK_FILE = 'last-stop-block.json';

// The immediately preceding Stop block ({ kind, cause, hash }); null when absent or unreadable.
function readLastStopBlock(stateDir) {
  const record = readJsonOrNull(path.join(stateDir, LAST_STOP_BLOCK_FILE));
  const isValid = record && [record.kind, record.cause, record.hash].every((field) => typeof field === 'string');
  return isValid ? record : null;
}

const writeLastStopBlock = (stateDir, record) => writeFileAtomic(path.join(stateDir, LAST_STOP_BLOCK_FILE), JSON.stringify(record));
const clearLastStopBlock = (stateDir) => fs.rmSync(path.join(stateDir, LAST_STOP_BLOCK_FILE), { force: true });

function readFileOrEmpty(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

// The checks and the reviewers saw the files, not the commits: a committed version that differs from its file was never validated.
function hasUnvalidatedCommits(root, baseSha, headSha) {
  const committed = listChangedNames(root, baseSha, headSha);
  const uncommitted = listChangedNames(root, headSha);
  return !committed || !uncommitted || committed.some((file) => uncommitted.includes(file));
}

// Moves the diff reference to the current HEAD (empty tree without commits), unless HEAD holds content that was not validated. Returns the reference.
function advanceBaseSha(root, stateDir) {
  const baseSha = readBaseSha(stateDir);
  const headSha = getHeadSha(root) || EMPTY_TREE_SHA;
  if (baseSha && isReachableObject(root, baseSha) && hasUnvalidatedCommits(root, baseSha, headSha)) return baseSha;
  writeBaseSha(stateDir, headSha);
  return headSha;
}

function deleteDiffFiles(stateDir, keptHash) {
  const diffsDirectory = getDiffsDir(stateDir);
  let names = [];
  try {
    names = fs.readdirSync(diffsDirectory);
  } catch {
    return;
  }
  for (const name of names.filter((entry) => entry.endsWith('.diff') && entry !== `${keptHash}.diff`)) {
    fs.rmSync(path.join(diffsDirectory, name), { force: true });
  }
}

module.exports = {
  takeDiffSnapshot,
  takeBranchSnapshot,
  writeEscapedHash,
  writeAgentHash,
  readAgentHash,
  claimFailedRound,
  readFailedRounds,
  writeFailedRounds,
  readLastStopBlock,
  writeLastStopBlock,
  clearLastStopBlock,
  markDiffValidated,
  isDiffValidated,
  markReviewed,
  isReviewed,
  markChecksGreen,
  areChecksGreen,
  readEscapedHash,
  advanceBaseSha,
  deleteDiffFiles,
  MISSING_DATA_DIR_WARNING,
  EMPTY_TREE_SHA,
  getProjectKey,
  resolveStateDir,
  getDiffsDir,
  getDiffFilePath,
  getGitState,
  getProjectRoot,
  getHeadSha,
  diffHash,
  getDiffSnapshot,
  getReviewSnapshot,
  getCodeSnapshot,
  listSessionRoots,
  rememberSessionRoot,
  readTurn,
  writeTurn,
  writeFileAtomic,
  readBaseSha,
  writeBaseSha,
  readVerdict,
  writeVerdict,
  writeDiffFileIfAbsent,
};
