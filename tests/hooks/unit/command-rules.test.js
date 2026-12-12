'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { findDenyReason, findAiAttributionReason } = require('../../../hooks/scripts/lib/command-rules');

// The home directory is injected, so no row depends on the real one.
const homeDirectory = path.join(path.parse(process.cwd()).root, 'users', 'someone');
const workingDirectory = path.join(homeDirectory, 'work', 'project');
const find = (command, options) => findDenyReason(command, { workingDirectory, homeDirectory, ...options });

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
  for (const command of commands) {
    test(`BT denies (${family}): ${JSON.stringify(command)}`, () => assert.ok(find(command)));
  }
}

const ignored = [
  "cat > n.md <<'EOF'\nrm -rf /\ngit push --force\nEOF", "git commit -m \"$(cat <<'EOF'\nBlock git push --force\n\nrm -rf / isn't allowed\nEOF\n)\"", 'git commit -m "say \\"hi\\"; git push --force"',
  "cat > deploy.sh <<'EOF'\nnpm publish\nEOF", 'git status # then git push --force', 'echo $((1 << 2))', 'echo "a & b" 2>&1 | head', "grep -c 'it' <<< \"don't\"",
  'if [ -d dist ]; then rm -rf dist; fi', 'for f in a b; do rm -rf "./$f"; done', 'npm --workspace pkg run publish', 'yarn workspace pkg run publish', 'pnpm --filter publish-tools test', 'npm publish --dry-run=true',
  'git branch -d merged', 'git push origin feature', 'sudo -n ls', 'npx --yes cowsay hi', 'timeout 30 npm test', 'echo \\\n  hello',
];

for (const command of ignored) {
  test(`BT ignores text that no shell runs: ${JSON.stringify(command)}`, () => assert.equal(find(command), null));
}

// Recursive deletion of the home or working directory, written in full.
const keptDirectories = { workingDirectory, parent: path.dirname(workingDirectory), home: homeDirectory, 'parent of home': path.dirname(homeDirectory) };

for (const [label, directory] of Object.entries(keptDirectories)) {
  const slashes = directory.replaceAll('\\', '/');
  for (const target of [slashes, `${slashes}/`, `${slashes}/*`]) {
    test(`BT denies rm -rf of the ${label} as ${target}`, () => assert.ok(find(`rm -rf "${target}"`)));
    test(`BT denies Remove-Item of the ${label} as ${target}`, () => assert.ok(find(`Remove-Item -Recurse -Force "${target}"`, { isPowerShell: true })));
  }
  test(`BT denies Remove-Item of the ${label} with backslashes`, () => assert.ok(find(`Remove-Item -Recurse -Force '${directory}'`, { isPowerShell: true })));
}

for (const target of ['../..', './../project', '"$(pwd)"', '"$PWD"']) {
  test(`BT denies rm -rf ${target}`, () => assert.ok(find(`rm -rf ${target}`)));
}

for (const target of [`${workingDirectory.replaceAll('\\', '/')}/dist`, '../other', 'src/*']) {
  test(`BT allows rm -rf of the subfolder ${target}`, () => assert.equal(find(`rm -rf "${target}"`), null));
}

const toGitBash = (directory) => directory.replaceAll('\\', '/').replace(/^([A-Za-z]):/, (match, drive) => `/${drive.toLowerCase()}`);
for (const target of ['/c', '/c/', '/d/*', toGitBash(homeDirectory), toGitBash(workingDirectory)]) {
  test(`BT recognizes the Git Bash path ${target}`, { skip: process.platform !== 'win32' }, () => assert.ok(find(`rm -rf ${target}`)));
}
test('BT allows a subfolder in Git Bash form', { skip: process.platform !== 'win32' }, () => assert.equal(find(`rm -rf ${toGitBash(workingDirectory)}/dist`), null));

test('BT checks a commit written on several lines for attribution', () => {
  assert.ok(findAiAttributionReason("# don't\ngit \\\n commit -m 'x' -m 'Generated with Claude Code'", workingDirectory));
});

const ghDenied = [
  'gh repo delete owner/name --yes', 'gh repo delete', 'gh -R owner/name release delete v1', 'gh release --repo owner/name delete v1', 'gh release delete-asset v1 a.zip',
  'gh issue delete 3', 'gh secret delete TOKEN', 'gh secret remove TOKEN', 'gh variable delete X', 'gh run delete 1', 'gh project item-delete 1 --id x', 'gh repo deploy-key delete 1',
  'gh repo sync --force', 'gh.exe repo delete x', 'git status && gh repo delete x', 'bash -c "gh repo delete x"',
  'gh api -X DELETE repos/o/r', 'gh api -XDELETE repos/o/r', 'gh api repos/o/r --method DELETE', 'gh api repos/o/r --method=delete',
  'gh api -X PATCH repos/o/r/git/refs/heads/main -f sha=abc -F force=true', 'gh api repos/o/r/git/refs/heads/main --field=force=true',
  "gh api graphql -f query='mutation { deleteRef(input: {refId: \"x\"}) { clientMutationId } }'",
];
const ghAllowed = [
  'gh pr create --title "delete old code" --body x', 'gh pr merge 3 --merge --delete-branch', 'gh pr checks --watch', 'gh release create v1 --verify-tag', 'gh repo view', 'gh repo sync',
  'gh issue view 3', 'gh issue list --search delete', 'gh search repos delete', 'gh cache delete --all', 'gh alias delete co', 'gh api repos/o/r', 'gh api -X PATCH repos/o/r -F force=false',
  'gh api repos/o/r/contents/delete.md', 'echo gh repo delete',
];

for (const isPowerShell of [false, true]) {
  for (const command of ghDenied) {
    // the single-quoted mutation is Bash quoting; it is not a PowerShell row today
    const skip = isPowerShell && command.includes("'mutation");
    test(`GH denies (PowerShell: ${isPowerShell}): ${command}`, { skip }, () => assert.match(find(command, { isPowerShell }) || '', /blocked/));
  }
  for (const command of ghAllowed) {
    test(`GH allows (PowerShell: ${isPowerShell}): ${command}`, () => assert.equal(find(command, { isPowerShell }), null));
  }
}

const attribution = 'Co-Authored-By: Claude <noreply@anthropic.com>';
for (const command of [`gh pr merge 3 --squash --body "${attribution}"`, `gh api -X PUT repos/o/r/contents/a -f "message=${attribution}"`]) {
  test(`GH denies attribution: ${command}`, () => assert.match(findAiAttributionReason(command, '.') || '', /attribution/));
}
for (const command of ['gh pr merge 3 --squash --body "fix parser"', 'gh pr create --body "Generated with Claude Code"']) {
  test(`GH allows other texts: ${command}`, () => assert.equal(findAiAttributionReason(command, '.'), null));
}
