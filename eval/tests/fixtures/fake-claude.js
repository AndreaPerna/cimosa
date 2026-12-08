'use strict';
// Test double for claude.exe: node fake-claude.js <mode> <streamFixture> [referenceDirectory] ... real claude arguments follow.
const fs = require('node:fs');
const path = require('node:path');
const { encodeProjectDirectoryName, getPluginStateKey } = require('../../lib/metrics');

const [mode, streamFixture, referenceDirectory] = process.argv.slice(2);
const configDirectory = process.env.CLAUDE_CONFIG_DIR;
const fixturesDirectory = __dirname;

if (process.argv.includes('--version')) {
  if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, 'version\n');
  process.stdout.write(`${process.env.FAKE_CLAUDE_VERSION || '2.1.336'} (Claude Code)\n`);
  process.exit(0);
}

function writeResiduals() {
  const projectDirectory = path.join(configDirectory, 'projects', encodeProjectDirectoryName(process.cwd()));
  fs.cpSync(path.join(fixturesDirectory, 'transcripts-full', 'sub'), path.join(projectDirectory, 'session'), { recursive: true });
  fs.copyFileSync(path.join(fixturesDirectory, 'transcripts-full', 'main.jsonl'), path.join(projectDirectory, 'session.jsonl'));
  const stateDirectory = path.join(configDirectory, 'plugins', 'data', 'cimosa-inline', 'state', getPluginStateKey(process.cwd()));
  fs.cpSync(path.join(fixturesDirectory, 'plugin-state-full'), stateDirectory, { recursive: true });
  if (process.env.CIMOSA_EVAL_TELEMETRY) fs.copyFileSync(path.join(fixturesDirectory, 'telemetry-full.jsonl'), process.env.CIMOSA_EVAL_TELEMETRY);
}

if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, 'model-call\n');
if (mode === 'record') {
  const resumeIndex = process.argv.indexOf('--resume');
  fs.appendFileSync(`${streamFixture}.calls`, `${JSON.stringify({ prompt: fs.readFileSync(0, 'utf8'), resume: resumeIndex < 0 ? null : process.argv[resumeIndex + 1] })}\n`);
}
process.stdin.resume();
writeResiduals();
if (referenceDirectory && referenceDirectory !== '-') fs.cpSync(referenceDirectory, process.cwd(), { recursive: true });
if (mode === 'sleep') {
  process.stdout.write(`${fs.readFileSync(streamFixture, 'utf8').split('\n')[0]}\n`);
  setInterval(() => {}, 1000);
} else {
  process.stdout.write(fs.readFileSync(streamFixture, 'utf8'));
  process.stdin.on('end', () => process.exit(mode === 'fail' ? 1 : 0));
  process.stdin.on('error', () => process.exit(0));
}
