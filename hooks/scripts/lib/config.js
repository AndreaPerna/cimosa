'use strict';
const fs = require('node:fs');
const path = require('node:path');

const LEVELS = ['lite', 'full'];
const DEFAULT_LEVEL = 'lite';
const COMMAND_NAMES = ['format', 'lint', 'typecheck', 'test', 'architecture'];

function getConfigPath(projectRoot) {
  return path.join(projectRoot, '.cimosa', 'config.json');
}

function readConfigFile(configPath) {
  let text;
  try {
    text = fs.readFileSync(configPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { absent: true };
    return { error: `cannot read ${configPath}: ${error.message}` };
  }
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return { raw: parsed };
    return { error: `${configPath} must contain a JSON object` };
  } catch (error) {
    return { error: `${configPath} is not valid JSON: ${error.message}` };
  }
}

function pickCommands(rawCommands, warnings) {
  const commands = {};
  const source = rawCommands && typeof rawCommands === 'object' ? rawCommands : {};
  for (const name of COMMAND_NAMES) {
    const value = source[name];
    if (typeof value === 'string' && value.trim() !== '') {
      commands[name] = value;
    } else {
      warnings.push(`commands.${name} is missing: the ${name} rule is disabled`);
    }
  }
  return commands;
}

function pickTestPaths(rawTestPaths, warnings) {
  if (Array.isArray(rawTestPaths) && rawTestPaths.every((entry) => typeof entry === 'string')) {
    return rawTestPaths;
  }
  warnings.push('testPaths is missing or invalid: test files with a document extension may skip the review');
  return [];
}

function pickLevel(rawLevel, warnings) {
  if (LEVELS.includes(rawLevel)) return rawLevel;
  warnings.push(`level ${JSON.stringify(rawLevel)} is invalid (expected lite or full): using ${DEFAULT_LEVEL}`);
  return DEFAULT_LEVEL;
}

function pickPlanPreview(rawPlanPreview, warnings) {
  if (rawPlanPreview !== undefined && typeof rawPlanPreview !== 'boolean') {
    warnings.push(`planPreview ${JSON.stringify(rawPlanPreview)} is invalid (expected true or false): the preview stays on`);
  }
  return rawPlanPreview !== false;
}

function pickTestShape(rawTestShape, warnings) {
  if (rawTestShape === 'diamond' || rawTestShape === 'pyramid') return rawTestShape;
  if (rawTestShape !== undefined) {
    warnings.push(`testShape ${JSON.stringify(rawTestShape)} is invalid (expected pyramid or diamond): using pyramid`);
  }
  return 'pyramid';
}

// Absent config is the normal lite default and stays silent; anything present is validated.
function loadConfig(projectRoot) {
  const file = readConfigFile(getConfigPath(projectRoot));
  const emptyConfig = { level: DEFAULT_LEVEL, commands: {}, testPaths: [], planPreview: true, testShape: 'pyramid' };
  if (file.absent) return { ...emptyConfig, warnings: [] };
  if (file.error) return { ...emptyConfig, warnings: [`${file.error}: using ${DEFAULT_LEVEL}`] };

  const warnings = [];
  return {
    level: pickLevel(file.raw.level, warnings),
    commands: pickCommands(file.raw.commands, warnings),
    testPaths: pickTestPaths(file.raw.testPaths, warnings),
    planPreview: pickPlanPreview(file.raw.planPreview, warnings),
    testShape: pickTestShape(file.raw.testShape, warnings),
    warnings,
  };
}

module.exports = { LEVELS, DEFAULT_LEVEL, COMMAND_NAMES, getConfigPath, loadConfig };
