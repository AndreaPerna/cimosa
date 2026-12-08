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

function runGit(workingDirectory, args) {
  try {
    return execFileSync('git', args, {
      cwd: workingDirectory,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 15000,
      maxBuffer: 256 * 1024 * 1024,
    }).trim();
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

function readContentId(root, { file, newMode }) {
  if (newMode === NO_FILE_MODE) return null;
  const absolute = path.join(root, file);
  const stats = fs.lstatSync(absolute);
  if (stats.isSymbolicLink()) return fs.readlinkSync(absolute);
  if (stats.isDirectory()) return [getHeadSha(absolute), runGit(absolute, ['status', '--porcelain']), runGit(absolute, ['diff', 'HEAD'])];
  return diffHash(fs.readFileSync(absolute));
}

function getTrackedDiff(root, baseSha) {
  const changedFiles = splitNulList(runGit(root, ['diff', '--name-only', '-z', '--no-renames', baseSha]));
  const excludes = changedFiles.filter(isSensitivePath).map((file) => `:(exclude,literal)${file}`);
  return runGit(root, ['diff', '--no-color', '--no-ext-diff', '--no-renames', baseSha, '--', '.', ...excludes]) || '';
}

function getUntrackedSection(root) {
  const files = splitNulList(readUntrackedNames(root))
    .filter((file) => !isSensitivePath(file))
    .sort();
  return files
    .map((file) => {
      try {
        return `untracked: ${file}\n${fs.readFileSync(path.join(root, file), 'utf8')}\n`;
      } catch {
        return `untracked: ${file}\n`;
      }
    })
    .join('');
}

// The diff is taken against baseSha (not HEAD) plus untracked files, with R19 files excluded.
// A missing baseSha falls back to HEAD, or to the empty tree when there are no commits.
function getDiffSnapshot(root, baseSha) {
  const base = resolveDiffBase(root, baseSha);
  if (!isReachableObject(root, base)) {
    const warning = `baseSha ${base} is unreachable: the diff is treated as non-empty`;
    return { text: '', hash: diffHash(`unreachable:${base}`), isEmpty: false, warning };
  }
  const text = getTrackedDiff(root, base) + getUntrackedSection(root);
  return { text, hash: diffHash(text), isEmpty: text === '', warning: null };
}

// Diff against baseSha; an unreachable baseSha falls back to the HEAD diff and is never treated as empty.
function takeDiffSnapshot(root, stateDir) {
  const baseSha = readBaseSha(stateDir);
  const snapshot = getDiffSnapshot(root, baseSha);
  if (!snapshot.warning) return { snapshot, isBaseUnreachable: false, isBaseMissing: !baseSha, warning: null };
  return { snapshot: { ...getDiffSnapshot(root, null), isEmpty: false }, isBaseUnreachable: true, isBaseMissing: false, warning: snapshot.warning };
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

// Moves the diff reference to the current HEAD (empty tree without commits) and returns it.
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

function advanceBaseSha(root, stateDir) {
  const newBaseSha = getHeadSha(root) || EMPTY_TREE_SHA;
  writeBaseSha(stateDir, newBaseSha);
  return newBaseSha;
}

function deleteDiffFiles(stateDir) {
  const diffsDirectory = getDiffsDir(stateDir);
  let names = [];
  try {
    names = fs.readdirSync(diffsDirectory);
  } catch {
    return;
  }
  for (const name of names.filter((entry) => entry.endsWith('.diff'))) {
    fs.rmSync(path.join(diffsDirectory, name), { force: true });
  }
}

module.exports = {
  takeDiffSnapshot,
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
  readTurn,
  writeTurn,
  writeFileAtomic,
  readBaseSha,
  writeBaseSha,
  readVerdict,
  writeVerdict,
  writeDiffFileIfAbsent,
};
