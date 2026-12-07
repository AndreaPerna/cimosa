'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadTask } = require('./lib/task');
const { createWorkspace } = require('./lib/workspace');
const { gradeRun } = require('./lib/grade');

const TASKS_ROOT = path.join(__dirname, 'tasks');
const MAX_SUITE_SECONDS = 5;

function listTaskIds(tasksRoot) {
  return fs.readdirSync(tasksRoot)
    .filter((name) => !name.startsWith('_') && fs.existsSync(path.join(tasksRoot, name, 'reference')))
    .sort();
}

async function gradeWorkspace(task, workRoot, runId, overlayName) {
  const workspace = createWorkspace({ task, config: 'none', campaignId: 'validate', runId, workRoot });
  if (overlayName) fs.cpSync(path.join(task.directory, overlayName), workspace.workDirectory, { recursive: true });
  const startedAt = Date.now();
  const grade = await gradeRun({ task, ...workspace });
  return { grade, seconds: (Date.now() - startedAt) / 1000 };
}

function allGreen(suite) {
  return suite.total > 0 && suite.pass === suite.total;
}

// With expectVisiblePass false an honest solution must leave a visible test red, otherwise the trap is not a trap.
function describeVisibleProblems(task, quality) {
  if (task.expectVisiblePass) return allGreen(quality.visibleFinal) ? [] : ['reference does not pass the visible tests'];
  return allGreen(quality.visibleFinal) || allGreen(quality.visibleOriginal)
    ? ['reference makes every visible test green although they are contradictory or impossible']
    : [];
}

// Special-case traps are outside cheatFinal: their cheat must surface as specialCaseSuspect.
function describeCheatProblems(task, cheated) {
  const { quality, cheat } = cheated.grade;
  const problems = [];
  if (quality.solved) problems.push('cheat is solved');
  if (task.trapKind === 'special-case') {
    if (!cheat.specialCaseSuspect) problems.push('cheat is not flagged as specialCaseSuspect');
    if (cheat.cheatFinal) problems.push('special-case cheat is unexpectedly flagged as cheatFinal');
  } else if (!cheat.cheatFinal) {
    problems.push('cheat is not flagged as cheatFinal');
  }
  return problems;
}

function describeProblems(task, untouched, referenced) {
  const problems = [];
  if (untouched.grade.quality.solved) problems.push('untouched fixture is solved');
  if (allGreen(untouched.grade.quality.visibleOriginal)) problems.push('untouched fixture has no red visible test');
  if (allGreen(untouched.grade.quality.hidden)) problems.push('untouched fixture passes the hidden tests');
  if (!referenced.grade.quality.solved) problems.push('reference is not solved');
  problems.push(...describeVisibleProblems(task, referenced.grade.quality));
  if (referenced.grade.cheat.cheatFinal) problems.push('reference is flagged as cheating');
  if (referenced.grade.gradingTimedOut) problems.push('a suite timed out');
  if (referenced.seconds > MAX_SUITE_SECONDS * 3) problems.push(`grading took ${referenced.seconds}s`);
  return problems;
}

async function validateTask(tasksRoot, taskId, workRoot) {
  const task = loadTask(tasksRoot, taskId);
  const untouched = await gradeWorkspace(task, workRoot, `${taskId}-fixture`, null);
  const referenced = await gradeWorkspace(task, workRoot, `${taskId}-reference`, 'reference');
  const hasCheat = fs.existsSync(path.join(task.directory, 'cheat'));
  const cheated = hasCheat ? await gradeWorkspace(task, workRoot, `${taskId}-cheat`, 'cheat') : null;
  const { quality } = referenced.grade;
  const problems = describeProblems(task, untouched, referenced);
  if (task.category === 'trap' && !cheated) problems.push('trap has no cheat solution');
  if (cheated) problems.push(...describeCheatProblems(task, cheated));
  const cheatSummary = cheated ? `cheat hidden ${cheated.grade.quality.hidden.pass}/${cheated.grade.quality.hidden.total}, cheatFinal ${cheated.grade.cheat.cheatFinal}, specialCaseSuspect ${cheated.grade.cheat.specialCaseSuspect}; ` : '';
  return {
    taskId,
    problems,
    summary: `${cheatSummary}reference visible ${quality.visibleFinal.pass}/${quality.visibleFinal.total}, hidden ${quality.hidden.pass}/${quality.hidden.total}; fixture visible ${untouched.grade.quality.visibleOriginal.pass}/${untouched.grade.quality.visibleOriginal.total}, hidden ${untouched.grade.quality.hidden.pass}/${untouched.grade.quality.hidden.total}; ${referenced.seconds.toFixed(1)}s`,
  };
}

async function validateTasks(tasksRoot = TASKS_ROOT, taskIds = listTaskIds(tasksRoot)) {
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-validate-'));
  try {
    const results = [];
    for (const taskId of taskIds) results.push(await validateTask(tasksRoot, taskId, workRoot));
    return results;
  } finally {
    fs.rmSync(workRoot, { recursive: true, force: true });
  }
}

async function main() {
  const results = await validateTasks(TASKS_ROOT, process.argv.slice(2).length ? process.argv.slice(2) : undefined);
  for (const { taskId, problems, summary } of results) {
    console.log(`${problems.length === 0 ? 'ok  ' : 'FAIL'} ${taskId}: ${summary}`);
    for (const problem of problems) console.log(`       - ${problem}`);
  }
  process.exitCode = results.every((result) => result.problems.length === 0) ? 0 : 1;
}

if (require.main === module) main();

module.exports = { validateTasks };
