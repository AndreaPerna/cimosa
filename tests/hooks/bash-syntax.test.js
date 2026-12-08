'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { findDenyReason, findAiAttributionReason } = require('../../hooks/scripts/lib/command-rules');

const workingDirectory = path.join(os.homedir(), 'work', 'project');
const find = (command, options) => findDenyReason(command, { workingDirectory, ...options });

const denied = {
  'several lines': [
    'git push origin main \\\n  --force', 'git push origin main \\\r\n  --force', "# don't rebuild\ngit push --force", "npm test # it's fine\nrm -rf ~",
    "cat > n.md <<'EOF'\ndon't\nEOF\ngit reset --hard", "cat <<-END > n.md\n\tit's\n\tEND\ngit push -f", 'git commit -m "fix 5\\" size" && git push --force',
    "echo $'don\\'t' && git push --force", 'git push origin main 2>&1 --force', 'cat <<EOF\nno end\ngit push --force',
  ],
  'text run by a shell': [
    'bash <<EOF\ngit push --force\nEOF', "cat <<'EOF' | sh\nrm -rf ~\nEOF", 'cat <<EOF\n$(git push --force)\nEOF', 'echo "$(git push --force)"', 'echo "`git push --force`"', 'echo $(git reset --hard)',
    'echo "$(echo "$(git push -f)")"', 'bash -ec "git push --force"', 'bash -euo pipefail -c "git push --force"', 'eval "git push --force"', 'cmd //c "git push --force"',
    "git commit -m \"$(cat <<'EOF'\nfix: don't crash\nEOF\n)\" && git push --force",
  ],
  'keywords and wrapper options': [
    'sudo -n rm -rf /', 'sudo -u bob rm -rf /', 'sudo --user=bob -- rm -rf /', 'env -i PATH=/bin git push --force', 'env -u HOME git push --force', 'npx --yes prisma migrate deploy', 'npx -p prisma prisma migrate deploy',
    'if [ -d x ]; then rm -rf ~; fi', 'if true; then :; else git reset --hard; fi', 'for b in x; do git push origin --delete $b; done', '! git push --force', '{ git reset --hard; }', 'while git push --force; do :; done',
    'timeout 30 git push --force', 'timeout -s KILL 30 git push --force', 'nice -n 5 git clean -fd', 'echo x | xargs -n 1 git push --force',
  ],
  'options with a value': [
    'pnpm --filter pkg publish', 'pnpm -w publish', 'npm --workspace pkg publish', 'npm -w pkg publish', 'docker --context prod push image', 'yarn --cwd pkg npm publish', 'yarn workspace pkg publish', 'yarn workspace pkg npm publish',
    'git --git-dir x/.git push --force', 'git --work-tree x reset --hard', 'npm publish --dry-run=false', 'npm publish --dry-run false',
  ],
  'equivalent git forms': [
    'git push --mirror origin', "git push --prune origin 'refs/heads/*:refs/heads/*'", 'git branch -d -f x', 'git branch -df x', 'git branch -d --force x', 'git branch --delete --force x',
  ],
};

for (const [family, commands] of Object.entries(denied)) {
  test(`the Bash rules deny: ${family}`, () => {
    for (const command of commands) assert.ok(find(command), command);
  });
}

test('the Bash rules ignore text that no shell runs', () => {
  const allowed = [
    "cat > n.md <<'EOF'\nrm -rf /\ngit push --force\nEOF", "git commit -m \"$(cat <<'EOF'\nBlock git push --force\n\nrm -rf / isn't allowed\nEOF\n)\"", 'git commit -m "say \\"hi\\"; git push --force"',
    "cat > deploy.sh <<'EOF'\nnpm publish\nEOF", 'git status # then git push --force', 'echo $((1 << 2))', 'echo "a & b" 2>&1 | head', "grep -c 'it' <<< \"don't\"",
    'if [ -d dist ]; then rm -rf dist; fi', 'for f in a b; do rm -rf "./$f"; done', 'npm --workspace pkg run publish', 'yarn workspace pkg run publish', 'pnpm --filter publish-tools test', 'npm publish --dry-run=true',
    'git branch -d merged', 'git push origin feature', 'sudo -n ls', 'npx --yes cowsay hi', 'timeout 30 npm test', 'echo \\\n  hello',
  ];
  for (const command of allowed) assert.equal(find(command), null, command);
});

test('recursive deletion of the home or working directory is denied when its path is written in full', () => {
  for (const directory of [workingDirectory, path.dirname(workingDirectory), os.homedir(), path.dirname(os.homedir())]) {
    const slashes = directory.replaceAll('\\', '/');
    for (const target of [slashes, `${slashes}/`, `${slashes}/*`]) {
      assert.ok(find(`rm -rf "${target}"`), target);
      assert.ok(find(`Remove-Item -Recurse -Force "${target}"`, { isPowerShell: true }), target);
    }
    assert.ok(find(`Remove-Item -Recurse -Force '${directory}'`, { isPowerShell: true }), directory);
  }
  for (const target of ['../..', './../project', '"$(pwd)"', '"$PWD"']) assert.ok(find(`rm -rf ${target}`), target);
  for (const target of [`${workingDirectory.replaceAll('\\', '/')}/dist`, '../other', 'src/*']) assert.equal(find(`rm -rf "${target}"`), null, target);
});

test('Git Bash drive paths are recognized on Windows', { skip: process.platform !== 'win32' }, () => {
  const toGitBash = (directory) => directory.replaceAll('\\', '/').replace(/^([A-Za-z]):/, (match, drive) => `/${drive.toLowerCase()}`);
  for (const target of ['/c', '/c/', '/d/*', toGitBash(os.homedir()), toGitBash(workingDirectory)]) assert.ok(find(`rm -rf ${target}`), target);
  assert.equal(find(`rm -rf ${toGitBash(workingDirectory)}/dist`), null);
});

test('a commit written on several lines is still checked for attribution', () => {
  assert.ok(findAiAttributionReason("# don't\ngit \\\n commit -m 'x' -m 'Generated with Claude Code'", workingDirectory));
});
