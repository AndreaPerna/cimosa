'use strict';
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const MAX_OUTPUT_CHARACTERS = 64 * 1024;
const isWindows = process.platform === 'win32';

// A plain child.kill() would leave the grandchildren of the shell running.
function killProcessTree(child) {
  if (isWindows) {
    // By full path: a bare name would also be looked for in the current directory, which is the project.
    spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

// Runs a configured command through the shell until deadlineAt (epoch ms), or with no time limit when it is omitted.
// Resolves { status, output, timedOut }; never rejects. Output keeps only its last characters.
function runCommand(command, { cwd, deadlineAt }) {
  return new Promise((resolve) => {
    const hasDeadline = deadlineAt !== undefined;
    const remainingMs = hasDeadline ? deadlineAt - Date.now() : null;
    if (hasDeadline && remainingMs <= 0) return resolve({ status: null, output: '', timedOut: true });

    const child = spawn(command, { cwd, shell: true, detached: !isWindows, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let output = '';
    let isSettled = false;
    const appendOutput = (chunk) => {
      output = (output + chunk).slice(-MAX_OUTPUT_CHARACTERS);
    };
    const settle = (result) => {
      if (isSettled) return;
      isSettled = true;
      clearTimeout(deadlineTimer);
      resolve({ output, ...result });
    };
    const deadlineTimer = hasDeadline ? setTimeout(() => {
      killProcessTree(child);
      settle({ status: null, timedOut: true });
    }, remainingMs) : null;

    child.stdout.setEncoding('utf8').on('data', appendOutput);
    child.stderr.setEncoding('utf8').on('data', appendOutput);
    child.on('error', (error) => {
      appendOutput(error.message);
      settle({ status: null, timedOut: false });
    });
    child.on('close', (status) => settle({ status, timedOut: false }));
  });
}

function tailLines(text, maxLines) {
  return text.trimEnd().split(/\r?\n/).slice(-maxLines).join('\n');
}

module.exports = { runCommand, tailLines };
