'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tokenizeBash } = require('../../../hooks/scripts/lib/bash-tokenizer');

// Simplified, bash/sh-only reader test (the real runsStdinAsScript in command-rules also strips wrappers and covers other shells and ssh): a heredoc body is run when a shell reads it.
const runsStdin = (tokens) => ['bash', 'sh'].includes(tokens[0]);

// [command, segments, isComplete]: commands taken from the pre-bash and bash-syntax tests.
const rows = [
  ['git push origin main \\\n  --force', [['git', 'push', 'origin', 'main', '--force']], true],
  ["# don't rebuild\ngit push --force", [['git', 'push', '--force']], true],
  ["cat > n.md <<'EOF'\ndon't\nEOF\ngit reset --hard", [['cat', '>', 'n.md'], ['git', 'reset', '--hard']], true],
  ["cat > n.md <<'EOF'\nrm -rf /\nEOF", [['cat', '>', 'n.md']], true],
  ['bash <<EOF\ngit push --force\nEOF', [['bash'], ['git', 'push', '--force']], true],
  ["cat <<'EOF' | sh\nrm -rf ~\nEOF", [['cat'], ['sh'], ['rm', '-rf', '~']], true],
  ['cat <<EOF\n$(git push --force)\nEOF', [['cat'], ['git', 'push', '--force']], true],
  ['echo "$(git push --force)"', [['git', 'push', '--force'], ['echo', '$(git push --force)']], true],
  ['echo "`git push --force`"', [['git', 'push', '--force'], ['echo', '`git push --force`']], true],
  ['echo "$(echo "$(git push -f)")"', [['git', 'push', '-f'], ['echo', '$(git push -f)'], ['echo', '$(echo "$(git push -f)")']], true],
  ["grep -c 'it' <<< \"don't\"", [['grep', '-c', 'it', "don't"]], true],
  ['git push origin main 2>&1 --force', [['git', 'push', 'origin', 'main', '2>&1', '--force']], true],
  ['git commit -m "say \\"hi\\"; git push --force"', [['git', 'commit', '-m', 'say "hi"; git push --force']], true],
  ['echo "a & b" 2>&1 | head', [['echo', 'a & b', '2>&1'], ['head']], true],
  ['echo "abc', [['echo', 'abc']], false],
  ['echo $(git x', [['git', 'x'], ['echo', '$(git x']], false],
];

// Only what matters is asserted: the arithmetic shift is not an unterminated heredoc, and the body of an unterminated heredoc is still seen as commands.
test('tokenizeBash reads $((1 << 2)) as complete', () => assert.equal(tokenizeBash('echo $((1 << 2))', runsStdin).isComplete, true));
test('tokenizeBash still yields the command in an unterminated heredoc', () => {
  const { segments, isComplete } = tokenizeBash('cat <<EOF\nno end\ngit push --force', runsStdin);
  assert.equal(isComplete, true);
  assert.ok(segments.some((tokens) => tokens.join(' ') === 'git push --force'));
});

for (const [command, segments, isComplete] of rows) {
  test(`tokenizeBash ${JSON.stringify(command)}`, () => {
    assert.deepEqual(tokenizeBash(command, runsStdin), { segments, isComplete });
  });
}
