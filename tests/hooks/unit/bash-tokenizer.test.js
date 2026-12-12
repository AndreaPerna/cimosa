'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tokenizeBash } = require('../../../hooks/scripts/lib/bash-tokenizer');

// Same stdin test as command-rules: a heredoc body is run when a shell reads it.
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
  ['cat <<EOF\nno end\ngit push --force', [['cat'], ['no', 'end'], ['git', 'push', '--force']], true],
  ['echo "$(git push --force)"', [['git', 'push', '--force'], ['echo', '$(git push --force)']], true],
  ['echo "`git push --force`"', [['git', 'push', '--force'], ['echo', '`git push --force`']], true],
  ['echo "$(echo "$(git push -f)")"', [['git', 'push', '-f'], ['echo', '$(git push -f)'], ['echo', '$(echo "$(git push -f)")']], true],
  ['echo $((1 << 2))', [['1'], ['echo', '$((1 << 2))']], true],
  ["grep -c 'it' <<< \"don't\"", [['grep', '-c', 'it', "don't"]], true],
  ['git push origin main 2>&1 --force', [['git', 'push', 'origin', 'main', '2>&1', '--force']], true],
  ['git commit -m "say \\"hi\\"; git push --force"', [['git', 'commit', '-m', 'say "hi"; git push --force']], true],
  ['echo "a & b" 2>&1 | head', [['echo', 'a & b', '2>&1'], ['head']], true],
  ['echo "abc', [['echo', 'abc']], false],
  ['echo $(git x', [['git', 'x'], ['echo', '$(git x']], false],
];

for (const [command, segments, isComplete] of rows) {
  test(`tokenizeBash ${JSON.stringify(command)}`, () => {
    assert.deepEqual(tokenizeBash(command, runsStdin), { segments, isComplete });
  });
}
