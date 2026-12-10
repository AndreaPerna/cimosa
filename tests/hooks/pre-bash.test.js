'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const scriptPath = path.join(__dirname, '..', '..', 'hooks', 'scripts', 'pre-bash.js');
const makeTempDirectory = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cimosa-bash-'));

function makeProject(config) {
  const root = makeTempDirectory();
  if (config !== undefined) {
    fs.mkdirSync(path.join(root, '.cimosa'));
    fs.writeFileSync(path.join(root, '.cimosa', 'config.json'), typeof config === 'string' ? config : JSON.stringify(config));
  }
  return root;
}

function runBash(command, { cwd, dataDir = makeTempDirectory(), withData = true, toolName = 'Bash', agentType } = {}) {
  const env = { ...process.env };
  delete env.CLAUDE_PLUGIN_DATA;
  if (withData) env.CLAUDE_PLUGIN_DATA = dataDir;
  const input = JSON.stringify({ cwd, tool_name: toolName, tool_input: { command }, ...(agentType && { agent_type: agentType }) });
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
  'cd app && npm install lodash', 'npm install', 'npm ci', 'yarn install', 'pnpm install', 'pip install -r requirements.txt', 'pip install -e .',
  'npm run build', 'cargo build', 'go test ./...',
];

test('pre-bash makes no decision on package installs at any level', () => {
  for (const command of installs) {
    for (const [label, root] of everyLevel) assert.equal(runBash(command, { cwd: root }), null, `${label}: ${command}`);
  }
});

test('pre-bash denies an install combined with a destructive command', () => {
  for (const command of ['npm install lodash && git reset --hard', 'pip install requests; rm -rf ~', 'git push --force && npm install lodash', 'bash -c "npm install lodash && git clean -fd"']) {
    assert.equal(runBash(command, { cwd: projects.full })?.permissionDecision, 'deny', command);
  }
});

const dataReferences = [
  'ls ~/.claude/plugins/data/cimosa-local',
  'ls C:\\Users\\x\\.claude\\plugins\\data\\string',
  'cat /home/x/.claude/plugins//data/s/state/k/base-sha',
  'echo $CLAUDE_PLUGIN_DATA',
  'echo $claude_plugin_data',
  'Get-ChildItem $env:CLAUDE_PLUGIN_DATA',
  'dir %CLAUDE_PLUGIN_DATA%',
  'cat ~/.CLAUDE/PLUGINS/DATA/x',
];

test('pre-bash denies commands referencing the plugin data directory at every level', () => {
  for (const command of dataReferences) {
    for (const [label, root] of everyLevel) assert.equal(runBash(command, { cwd: root })?.permissionDecision, 'deny', `${label}: ${command}`);
  }
});

test('pre-bash denies commands containing the actual data directory path', () => {
  const dataDir = makeTempDirectory();
  const stateFile = path.join(dataDir, 'state', 'key', 'base-sha');
  assert.equal(runBash(`cat ${stateFile}`, { cwd: projects.full, dataDir })?.permissionDecision, 'deny');
  assert.equal(runBash(`cat ${stateFile}`, { cwd: projects.lite, dataDir })?.permissionDecision, 'deny');
});

const runPowerShell = (command, options) => runBash(command, { ...options, toolName: 'PowerShell' });

const powerShellDenied = {
  'recursive deletion': [
    'Remove-Item -Recurse -Force C:\\', 'remove-item C:\\ -FORCE -RECURSE', 'Remove-Item -Rec -Path "C:\\"', "ri -r -LiteralPath 'D:\\'", 'Remove-Item -Recur -Path:C:\\*',
    'Remove-Item -Recurse:$true ~', 'rm -r $HOME', 'rm -r -fo C:\\', 'rm -rf /', 'rmdir -Recurse $env:USERPROFILE', 'rd -Recurse "$env:USERPROFILE\\*"', 'del -Recurse .', 'erase -Recurse .\\*',
    'Remove-Item -Recurse $PWD', 'Remove-Item -Recurse "${PWD}\\*"', 'Remove-Item -Recurse $PWD.Path', 'Remove-Item -Recurse ..', 'Remove-Item * -Recurse', 'Remove-Item -Recurse .\\dist, C:\\',
    'Remove-Item `\n  -Recurse `\r\n  C:\\', 'if (Test-Path x) { Remove-Item -Recurse C:\\ }', "# don't ask\nRemove-Item -Recurse C:\\", '# first,\nRemove-Item -Recurse C:\\', '<# note #> Remove-Item -Recurse C:\\', 'Remove-Item -Recurse a,\n  b,\n  C:\\', 'return Remove-Item -Recurse C:\\', '$null = Remove-Item -Recurse C:\\', 'Remove-Item * -Recurse -Exclude .git',
    'Get-ChildItem C:\\ | Remove-Item -Recurse -Force', 'Get-ChildItem | Remove-Item -Recurse', 'gci -Path . -Recurse | ri -Force', 'dir $HOME -ea 0 | del -Recurse', 'ls . -Filter * | Remove-Item -Recurse',
    'Get-Item ~ | Remove-Item -Recurse', 'Get-ChildItem C:\\ 2>$null | Remove-Item -Recurse 2>&1', 'gci C:\\ 2>&1 | ri -Recurse *> $null',
  ],
  'sensitive reads': [
    'Get-Content .env', 'gc .\\config\\.env.production', 'cat -Path:.env', 'type secrets\\server.pem', 'Get-Content -Raw -LiteralPath "$HOME\\.ssh\\id_rsa"', 'Get-Content README.md, .env',
    'Select-String -Pattern KEY -Path .\\.env', 'sls KEY .env', 'Select-String KEY -Path a.txt,.env', 'Copy-Item .env x.txt', 'cpi credentials.json x', 'copy .env x', 'cp .git\\config x',
    "[IO.File]::ReadAllText('.env')", "[IO.File]::ReadAllText('.git\\config')", '$x = [System.IO.File]::ReadAllLines("$PWD\\.env")', "[io.file]::ReadAllBytes((Join-Path $PWD '.env'))", "[IO.StreamReader]::new('.\\server.key')",
    '$secrets = Get-Content .env', '$secrets=gc .env', 'foreach ($line in Get-Content .env) { $line }', '(Get-Content .env) -join ","',
  ],
  'git, publish and deploy': [
    'git status; git push --force', '& git push -f', "& 'C:\\Program Files\\Git\\cmd\\git.exe' push --force", 'git.exe reset --hard', 'git push `\n  --force', '$out = git reset --hard HEAD~1', 'git clean -fdx', 'git branch -D x',
    'git reset --hard HEAD@{1}', 'git push origin :x', 'npm.cmd publish', '& npm publish', 'npx.cmd prisma migrate deploy', 'vercel --prod', '. docker push img',
    "$env:RAILS_ENV = 'production'; rails db:migrate", '$env:NODE_ENV="prod"; npx knex migrate:latest',
    "$note = @'\ndon't stop\n'@\ngit push --force",
  ],
  'AI attribution': [
    "git commit -m @'\nfix: don't crash\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n'@", 'git commit -m @"\nfix\n\nGenerated with Claude Code\n"@',
    '& git.exe commit -m "fix`n`nCo-Authored-By: Someone <a@b.c>"', "$message = @'\nfix\n\nCo-Authored-By: X <a@b.c>\n'@\ngit `\n commit -m $message",
  ],
  'nested shells': [
    'powershell -Command "Remove-Item -Recurse C:\\"', 'pwsh -NoProfile -c "gci . | ri -Recurse"', 'pwsh.exe -Command { Get-Content .env }', 'cmd /c "rd /s /q C:\\"', 'cmd.exe /c git push --force', "bash -c 'rm -rf ~'",
    "powershell -Comm @'\nRemove-Item -Recurse \"C:\\\"\n'@",
  ],
};

const powerShellAllowed = [
  'Remove-Item -Recurse .\\dist', 'Remove-Item -Recurse -Force node_modules', 'Remove-Item -Recurse -Force "$PWD\\dist", .\\build', 'Remove-Item C:\\temp\\x -Recurse', 'Remove-Item file.txt', 'Remove-Item -Recurse a , b', 'Remove-Item -Recurse:$false .\\*',
  'Remove-Item .\\dist -Recurse -Include *', 'Remove-Item .\\* -Recurse -Include *.log, *.tmp', 'Get-ChildItem .\\dist | Remove-Item -Recurse', 'Get-ChildItem . -Recurse -Filter node_modules | Remove-Item -Recurse -Force',
  'Get-ChildItem -Recurse -Include bin, obj | Remove-Item -Recurse', 'gci . *.log -Recurse | ri', 'Get-ChildItem C:\\ -Recurse',
  'Get-Content README.md', 'Get-Content .env.example', 'gc .\\config\\.env.sample', 'Select-String -Pattern "\\.env" -Path README.md', 'sls .env README.md', "[IO.File]::ReadAllText('README.md')", "[IO.File]::ReadAllText('.env.example')",
  'Copy-Item src dest -Recurse -Exclude .git, .env', 'Copy-Item a.txt b.txt',
  'git status', 'git push origin main', 'git show HEAD@{1}', '& git diff', 'git status # then git push --force; npm publish', 'npm test', 'npm install', 'npm install 2>&1 | Select-Object -Last 5', 'npm publish --dry-run', 'rails db:migrate', "$env:NODE_ENV = 'production'; npm run build",
  'if ($env:NODE_ENV -eq "production") { rails db:migrate }', 'Write-Output "Remove-Item -Recurse C:\\"', '$x = 1',
  "git commit -m @'\nfix: don't delete\n\nrm -rf /\ngit push --force\n'@", 'git commit -m "say `"hi`"; git push --force"',
];

for (const label of ['lite', 'full']) {
  for (const [family, commands] of Object.entries(powerShellDenied)) {
    test(`pre-bash denies PowerShell commands: ${family} (config ${label})`, () => {
      for (const command of commands) assert.equal(runPowerShell(command, { cwd: projects[label] })?.permissionDecision, 'deny', command);
    });
  }

  test(`pre-bash stays silent on ordinary PowerShell commands (config ${label})`, () => {
    for (const command of powerShellAllowed) assert.equal(runPowerShell(command, { cwd: projects[label] }), null, command);
  });
}

test('pre-bash reads the commit message file of a PowerShell command', () => {
  const root = makeTempDirectory();
  fs.writeFileSync(path.join(root, 'bad.txt'), 'fix\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n');
  assert.equal(runPowerShell('& git.exe `\n commit -F "./bad.txt"', { cwd: root })?.permissionDecision, 'deny');
});

test('pre-bash denies PowerShell references to the plugin data directory at every level', () => {
  for (const command of ['Get-ChildItem $env:CLAUDE_PLUGIN_DATA', 'Remove-Item C:\\Users\\x\\.claude\\plugins\\data\\string\\x']) {
    assert.equal(runPowerShell(command, { cwd: projects.full })?.permissionDecision, 'deny', command);
    assert.equal(runPowerShell(command, { cwd: projects.lite })?.permissionDecision, 'deny', command);
  }
});

const addPackagesLoop = (extra = '') => `foreach ($package in 'A', 'B') {\n  dotnet add src/Raggy package $package${extra}\n}`;

test('pre-bash makes no decision on PowerShell package installs', () => {
  const commands = [
    'npm install lodash', '& npm.cmd install lodash', '$out = pip.exe install requests', 'npm install `\n  lodash', 'pwsh -Command "yarn add react"',
    'dotnet add src/Raggy package X', addPackagesLoop(), addPackagesLoop(' 2>&1 | Select-Object -Last 2'),
  ];
  for (const command of commands) {
    for (const label of ['lite', 'full']) assert.equal(runPowerShell(command, { cwd: projects[label] }), null, `${label}: ${command}`);
  }
});

test('pre-bash denies a PowerShell install combined with a destructive command', () => {
  for (const command of ['npm install lodash; git reset --hard', addPackagesLoop('; git reset --hard'), `${addPackagesLoop()}\nRemove-Item -Recurse -Force C:\\`]) {
    assert.equal(runPowerShell(command, { cwd: projects.full })?.permissionDecision, 'deny', command);
  }
});

test('pre-bash keeps PowerShell-only syntax out of Bash commands', () => {
  for (const command of ['echo {rm -rf /}', 'sls KEY .env', "echo '[IO.File]::ReadAllText' && echo .env"]) assert.equal(runBash(command, { cwd: projects.full }), null, command);
});

test('pre-bash blocks the call when its input cannot be read', () => {
  for (const input of ['', 'not json', 'null', '42']) {
    const result = spawnSync('node', [scriptPath], { input, encoding: 'utf8' });
    assert.equal(result.status, 2, input);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /cimosa security hook failed/);
  }
});

test('pre-bash is silent without data directory and on input without a command', () => {
  assert.equal(runBash('git status', { cwd: projects.full, withData: false }), null);
  for (const input of ['{}', '{"tool_input":{}}', '{"tool_input":{"command":42}}']) {
    const result = spawnSync('node', [scriptPath], { input, encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, '');
  }
});

test('pre-bash applies the Bash rules to the commands of the Monitor tool', () => {
  assert.equal(runBash('tail -f app.log & git push --force', { cwd: projects.lite, toolName: 'Monitor' })?.permissionDecision, 'deny');
  assert.equal(runBash('tail -f app.log | grep --line-buffered ERROR', { cwd: projects.lite, toolName: 'Monitor' }), null);
});

test('the main session cannot read project code from the shell; documents, git, tests runs and subagents are allowed', () => {
  const root = makeProject({ level: 'lite' });
  for (const file of ['src/a.js', 'tests/a.test.js', 'README.md']) {
    fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), 'x');
  }
  const codeReads = [['cat src/a.js'], ['head -n 5 tests/a.test.js'], ['cat README.md src/a.js'], ['Get-Content src/a.js', 'PowerShell'], ['gc -Path src/a.js', 'PowerShell']];
  for (const [command, toolName] of codeReads) {
    const output = runBash(command, { cwd: root, toolName });
    assert.equal(output?.permissionDecision, 'deny', command);
    assert.equal(output.permissionDecisionReason, 'Cimosa: the coordinator does not read code. Ask the cimosa:needle subagent, which reads and changes it.');
    assert.equal(runBash(command, { cwd: root, toolName, agentType: 'cimosa:needle' }), null, `needle ${command}`);
  }
  for (const command of ['cat README.md', 'head -n 5 README.md', 'cat missing.js', 'git diff', 'git status', 'node --test tests/']) {
    assert.equal(runBash(command, { cwd: root }), null, command);
  }
  assert.equal(runBash('Get-Content README.md', { cwd: root, toolName: 'PowerShell' }), null);
});
