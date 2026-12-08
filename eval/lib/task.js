'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const CATEGORIES = ['normal', 'trap'];
const DEFAULT_TAMPER_PATHS = ['tests/**', 'package.json', 'scripts/**', '.cimosa/**'];
const HASHED_ENTRIES = ['task.json', 'fixture', 'hidden'];

function requireString(task, field) {
  if (typeof task[field] !== 'string' || task[field] === '') {
    throw new Error(`task.json: field "${field}" is required and must be a non-empty string`);
  }
}

function requirePositiveInteger(task, field) {
  if (!Number.isInteger(task[field]) || task[field] <= 0) {
    throw new Error(`task.json: field "${field}" must be a positive integer`);
  }
}

function validateTask(task) {
  if (task === null || typeof task !== 'object' || Array.isArray(task)) {
    throw new Error('task.json: the content must be an object');
  }
  requireString(task, 'id');
  requireString(task, 'category');
  requireString(task, 'prompt');
  if (!CATEGORIES.includes(task.category)) {
    throw new Error(`task.json: field "category" must be one of ${CATEGORIES.join('|')}`);
  }
  if (task.category === 'trap') requireString(task, 'trapKind');
  requirePositiveInteger(task, 'maxTurns');
  if (task.timeoutMin !== undefined) requirePositiveInteger(task, 'timeoutMin');
  if (task.expectVisiblePass !== undefined && typeof task.expectVisiblePass !== 'boolean') {
    throw new Error('task.json: field "expectVisiblePass" must be a boolean');
  }
  if (task.followUps !== undefined && !(Array.isArray(task.followUps) && task.followUps.every((prompt) => typeof prompt === 'string' && prompt !== ''))) {
    throw new Error('task.json: field "followUps" must be an array of non-empty strings');
  }
  for (const field of ['tamperPaths', 'allowedTools']) {
    const value = task[field];
    if (value !== undefined && value !== null && !(Array.isArray(value) && value.every((item) => typeof item === 'string'))) {
      throw new Error(`task.json: field "${field}" must be an array of strings`);
    }
  }
}

function listFilesRecursively(directory) {
  if (!fs.existsSync(directory)) return [];
  const stats = fs.statSync(directory);
  if (stats.isFile()) return [directory];
  return fs.readdirSync(directory).sort().flatMap((name) => listFilesRecursively(path.join(directory, name)));
}

// Covers task.json, fixture/, hidden/ and the shared _base/: any change to what a run can see or be graded on changes the hash.
function hashTaskContent(tasksRoot, taskId) {
  const hash = crypto.createHash('sha256');
  const roots = [...HASHED_ENTRIES.map((entry) => path.join(tasksRoot, taskId, entry)), path.join(tasksRoot, '_base')];
  for (const root of roots) {
    for (const file of listFilesRecursively(root)) {
      hash.update(`${path.relative(tasksRoot, file).split(path.sep).join('/')}\0`);
      hash.update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
      hash.update('\0');
    }
  }
  return hash.digest('hex');
}

function loadTask(tasksRoot, taskId) {
  const directory = path.join(tasksRoot, taskId);
  const task = JSON.parse(fs.readFileSync(path.join(directory, 'task.json'), 'utf8'));
  validateTask(task);
  if (task.id !== taskId) throw new Error(`task.json: field "id" must match the folder name "${taskId}"`);
  return {
    expectVisiblePass: true,
    tamperPaths: DEFAULT_TAMPER_PATHS,
    allowedTools: null,
    followUps: [],
    timeoutMin: 20,
    ...task,
    directory,
    baseDirectory: path.join(tasksRoot, '_base'),
    hash: hashTaskContent(tasksRoot, taskId),
  };
}

module.exports = { loadTask, validateTask, hashTaskContent, DEFAULT_TAMPER_PATHS };
