'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { buildRunEnv, buildClaudeArgs, resolveClaudeExecutable } = require('./lib/env');

const REPO_ROOT = path.resolve(__dirname, '..');
const CONFIGS = ['none', 'lite', 'full'];
const PREFLIGHT_PROMPT = 'Reply with exactly: OK';
const TIMEOUT_MS = 120000;

function parseOptions(argv) {
  const options = { config: 'none', ref: 'HEAD', model: 'haiku' };
  for (let index = 0; index < argv.length; index += 2) {
    const name = argv[index].replace(/^--/, '');
    if (!(name in options)) throw new Error(`unknown option ${argv[index]}`);
    options[name] = argv[index + 1];
  }
  if (!CONFIGS.includes(options.config)) throw new Error(`--config must be one of ${CONFIGS.join('|')}`);
  return options;
}

const sameDirectory = (left, right) => path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase();

function checkIsolation(initEvent, { config, pluginDirectory }) {
  const violations = [];
  const loadedPlugins = (initEvent.plugins || []).filter((plugin) => plugin.path !== 'builtin');
  if (config === 'none' && loadedPlugins.length > 0) {
    violations.push(`plugins loaded in config none: ${loadedPlugins.map((plugin) => plugin.name).join(', ')}`);
  }
  if (config !== 'none') {
    const isOnlyString =
      loadedPlugins.length === 1 && loadedPlugins[0].name === 'string' && sameDirectory(loadedPlugins[0].path, pluginDirectory);
    if (!isOnlyString) violations.push(`expected only string from ${pluginDirectory}, got ${JSON.stringify(loadedPlugins)}`);
  }
  const foreignNames = [...(initEvent.agents || []), ...(initEvent.skills || [])].filter(
    (name) => name.includes(':') && !name.startsWith('string:'),
  );
  if (foreignNames.length > 0) violations.push(`foreign agents or skills: ${foreignNames.join(', ')}`);
  if ((initEvent.mcp_servers || []).length > 0) violations.push('MCP servers loaded');
  if (initEvent.agent) violations.push(`main agent overridden: ${initEvent.agent}`);
  return violations;
}

function hashFileIfPresent(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function hashRealSettings() {
  const home = os.homedir();
  return {
    settings: hashFileIfPresent(path.join(home, '.claude', 'settings.json')),
    claudeJson: hashFileIfPresent(path.join(home, '.claude.json')),
  };
}

function resolvePluginDirectory(ref) {
  const sha = execFileSync('git', ['rev-parse', `${ref}^{commit}`], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
  const worktree = path.join(REPO_ROOT, 'eval', '.cache', 'worktrees', sha);
  if (!fs.existsSync(worktree)) {
    execFileSync('git', ['worktree', 'add', '--detach', worktree, sha], { cwd: REPO_ROOT, stdio: 'ignore' });
  }
  return worktree;
}

function runClaude(executable, args, env, cwd) {
  return new Promise((resolve) => {
    const child = spawn(executable, args, { env, cwd, shell: false, windowsHide: true });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, stdout, stderr });
    });
    child.stdin.end(PREFLIGHT_PROMPT);
  });
}

function parseStream(stdout) {
  const events = stdout.split('\n').filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
  const initEvent = events.find((event) => event.type === 'system' && event.subtype === 'init');
  const resultEvent = events.filter((event) => event.type === 'result').pop();
  return { initEvent, resultEvent };
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  const executable = resolveClaudeExecutable();
  if (!executable) throw new Error('claude.exe not found on PATH');
  const before = hashRealSettings();
  const runDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'string-eval-preflight-'));
  for (const name of ['home', 'tmp', 'work']) fs.mkdirSync(path.join(runDirectory, name));
  const mcpConfigPath = path.join(runDirectory, 'empty-mcp.json');
  fs.writeFileSync(mcpConfigPath, '{"mcpServers":{}}');
  const pluginDirectory = options.config === 'none' ? null : resolvePluginDirectory(options.ref);
  const env = buildRunEnv({ runDirectory });
  const args = buildClaudeArgs({ pluginDirectory, mcpConfigPath, model: options.model, maxTurns: 2 });
  const { exitCode, stdout, stderr } = await runClaude(executable, args, env, path.join(runDirectory, 'work'));
  const { initEvent, resultEvent } = parseStream(stdout);
  const after = hashRealSettings();

  const violations = initEvent ? checkIsolation(initEvent, { config: options.config, pluginDirectory }) : ['no init event'];
  if (!resultEvent || resultEvent.is_error) violations.push(`run failed: ${(resultEvent && resultEvent.subtype) || stderr.slice(0, 200)}`);
  if (JSON.stringify(before) !== JSON.stringify(after)) violations.push('real settings changed during the run');

  console.log(
    JSON.stringify(
      {
        cliVersion: initEvent && initEvent.claude_code_version,
        model: initEvent && initEvent.model,
        plugins: initEvent && initEvent.plugins.filter((plugin) => plugin.path !== 'builtin'),
        mcpServers: initEvent && initEvent.mcp_servers,
        mainAgent: (initEvent && initEvent.agent) || 'default',
        configDir: env.CLAUDE_CONFIG_DIR,
        runDirectory,
        costUsd: resultEvent && resultEvent.total_cost_usd,
        exitCode,
        settingsHashes: { before, after },
        violations,
      },
      null,
      2,
    ),
  );
  process.exitCode = violations.length === 0 ? 0 : 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 2;
  });
}

module.exports = { checkIsolation, parseOptions, parseStream };
