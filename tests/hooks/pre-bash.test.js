'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const scriptPath = path.join(__dirname, '..', '..', 'hooks', 'scripts', 'pre-bash.js');
const makeTempDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'string-bash-'));

function makeProject(config) {
  const root = makeTempDirectory();
  if (config !== undefined) {
    fs.mkdirSync(path.join(root, '.string'));
    fs.writeFileSync(path.join(root, '.string', 'config.json'), typeof config === 'string' ? config : JSON.stringify(config));
  }
  return root;
}

function runBash(command, { cwd, dataDir = makeTempDirectory(), withData = true } = {}) {
  const env = { ...process.env };
  delete env.CLAUDE_PLUGIN_DATA;
  if (withData) env.CLAUDE_PLUGIN_DATA = dataDir;
  const input = JSON.stringify({ cwd, tool_name: 'Bash', tool_input: { command } });
  const result = spawnSync('node', [scriptPath], { input, encoding: 'utf8', env });
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput : null;
}

const projects = {
  absent: makeProject(),
  invalid: makeProject('{ not json'),
  lite: makeProject({ level: 'lite' }),
  full: makeProject({ level: 'full' }),
};

const everyLevel = Object.entries(projects);

const denied = [
  'rm -rf /', 'rm -rf ~', 'rm -rf .', 'rm -rf ./', 'rm -rf *', 'rm -rf /*', 'rm -fr "$HOME"', 'rm -r C:/',
  'sudo rm -rf /',
  'cd x && rm -rf ..',
  'Remove-Item -Recurse -Force C:\\',
  'Remove-Item -Force -Recurse -Path "C:\\"',
  'rd /s /q C:\\',
  'powershell -Command "Remove-Item -Recurse -Force C:\\"',
  'bash -c "git push --force"',
  'git push --force', 'git push -f', 'git push --force-with-lease', 'git push origin main --force', 'git push origin +main',
  'git -C repo push -f origin main',
  'git push origin --delete x', 'git push origin :x',
  'git reset --hard', 'git reset --hard HEAD~1',
  'git clean -fdx', 'git clean -f',
  'git branch -D x', 'git branch -D -f x',
  'npm publish', 'npm publish --access public', 'pnpm publish', 'yarn npm publish', 'cargo publish', 'docker push img:latest', 'twine upload dist/*',
  'firebase deploy', 'fly deploy', 'vercel --prod', 'netlify deploy --prod', 'npx prisma migrate deploy', 'RAILS_ENV=production rails db:migrate',
  'git commit -m "feat\n\nCo-Authored-By: Claude <noreply@anthropic.com>"',
  'git commit -m "Generated with Claude Code"',
  'git commit -m "x" -m "Co-authored-by: Someone <a@b.c>"',
  'git commit -am "x\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)"',
  'git commit -m "$(cat <<\'EOF\'\nfix\n\nCo-Authored-By: Claude <noreply@anthropic.com>\nEOF\n)"',
  'cat .env', 'cat config/.env.production', 'type secrets\\server.pem', 'Get-Content id_rsa', 'head -n 5 ~/.ssh/id_rsa', 'cat .git/config', 'cp credentials.json /tmp/x',
];

const allowed = [
  'git status', 'git diff', 'git diff --stat HEAD', 'git log --oneline -5', 'git push', 'git push origin main', 'git push -u origin feature',
  'git push --follow-tags', 'git commit -m "normal message"', 'git commit -am "fix: handle empty input"', 'git commit --amend --no-edit',
  'git commit -m "Add Claude Code plugin support"', 'git reset --soft HEAD~1', 'git reset HEAD file.js', 'git merge feature', 'git clean -n', 'git clean -nfd',
  'git branch -d merged', 'git branch', 'git checkout -b x', 'git log --grep="Co-Authored-By"',
  'rm -rf node_modules', 'rm -rf dist', 'rm -rf ./build', 'rm -f file.txt', 'rm file', 'Remove-Item -Force file.txt', 'Remove-Item -Recurse -Force node_modules',
  'npm install', 'npm ci', 'npm test', 'npm run build', 'npm run publish', 'npm publish --dry-run', 'node --test tests/hooks', 'ls -la', 'echo hello',
  'cat package.json', 'cat .env.example', 'cat src/index.js', 'cat .gitignore', 'grep -rn "\\.pem" src', 'node script.js', 'vercel', 'netlify deploy',
  'rails db:migrate', 'echo "rm -rf /"',
];

for (const [label, root] of everyLevel) {
  test(`pre-bash denies dangerous commands (config ${label})`, () => {
    for (const command of denied) {
      const output = runBash(command, { cwd: root });
      assert.equal(output?.permissionDecision, 'deny', command);
      assert.equal(output.hookEventName, 'PreToolUse');
      assert.ok(output.permissionDecisionReason.length > 0, command);
    }
  });

  test(`pre-bash stays silent on ordinary commands (config ${label})`, () => {
    for (const command of allowed) assert.equal(runBash(command, { cwd: root }), null, command);
  });
}

test('pre-bash allows the vendored security-audit validators in full', () => {
  const validator = path.join(__dirname, '..', '..', 'skills', 'security-audit', 'validate-findings.cjs');
  assert.equal(runBash(`node ${validator} out`, { cwd: projects.full }), null);
});

test('pre-bash reads the commit message from -F and --file', () => {
  const root = makeTempDirectory();
  fs.writeFileSync(path.join(root, 'bad.txt'), 'fix\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n');
  fs.writeFileSync(path.join(root, 'good.txt'), 'fix: normal message\n');
  for (const command of ['git commit -F bad.txt', 'git commit --file=bad.txt', 'git commit --file bad.txt']) {
    assert.equal(runBash(command, { cwd: root })?.permissionDecision, 'deny', command);
  }
  assert.equal(runBash('git commit -F good.txt', { cwd: root }), null);
  assert.equal(runBash('git commit -F missing.txt', { cwd: root }), null);
});

const installs = [
  'npm install lodash', 'npm i -D typescript', 'npm add left-pad', 'pnpm add zod', 'yarn add react', 'pip install requests', 'python -m pip install requests',
  'uv add httpx', 'poetry add flask', 'cargo add serde', 'go get github.com/x/y', 'dotnet add package Newtonsoft.Json', 'composer require monolog/monolog',
  'cd app && npm install lodash',
];
const notInstalls = [
  'npm install', 'npm ci', 'yarn install', 'pnpm install', 'pip install -r requirements.txt', 'pip install -e .', 'npm run build', 'cargo build', 'go test ./...',
];

test('pre-bash asks before installing a named package in full only', () => {
  for (const command of installs) {
    const output = runBash(command, { cwd: projects.full });
    assert.equal(output?.permissionDecision, 'ask', command);
    for (const label of ['absent', 'invalid', 'lite']) assert.equal(runBash(command, { cwd: projects[label] }), null, `${label}: ${command}`);
  }
  for (const command of notInstalls) assert.equal(runBash(command, { cwd: projects.full }), null, command);
});

const dataReferences = [
  'ls ~/.claude/plugins/data/string-local',
  'ls C:\\Users\\x\\.claude\\plugins\\data\\string',
  'cat /home/x/.claude/plugins//data/s/state/k/base-sha',
  'echo $CLAUDE_PLUGIN_DATA',
  'echo $claude_plugin_data',
  'Get-ChildItem $env:CLAUDE_PLUGIN_DATA',
  'dir %CLAUDE_PLUGIN_DATA%',
  'cat ~/.CLAUDE/PLUGINS/DATA/x',
];

test('pre-bash denies commands referencing the plugin data directory in full only', () => {
  for (const command of dataReferences) {
    assert.equal(runBash(command, { cwd: projects.full })?.permissionDecision, 'deny', command);
    for (const label of ['absent', 'invalid', 'lite']) assert.equal(runBash(command, { cwd: projects[label] }), null, `${label}: ${command}`);
  }
});

test('pre-bash denies commands containing the actual data directory path in full', () => {
  const dataDir = makeTempDirectory();
  const stateFile = path.join(dataDir, 'state', 'key', 'base-sha');
  assert.equal(runBash(`cat ${stateFile}`, { cwd: projects.full, dataDir })?.permissionDecision, 'deny');
  assert.equal(runBash(`cat ${stateFile}`, { cwd: projects.lite, dataDir }), null);
});

test('pre-bash is silent without data directory and on malformed input', () => {
  assert.equal(runBash('git status', { cwd: projects.full, withData: false }), null);
  for (const input of ['', 'not json', '{}', '{"tool_input":{}}', '{"tool_input":{"command":42}}']) {
    const result = spawnSync('node', [scriptPath], { input, encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, '');
  }
});
