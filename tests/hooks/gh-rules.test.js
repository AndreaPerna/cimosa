'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { findDenyReason, findAiAttributionReason } = require('../../hooks/scripts/lib/command-rules');

const denied = [
  'gh repo delete owner/name --yes', 'gh repo delete', 'gh -R owner/name release delete v1', 'gh release --repo owner/name delete v1', 'gh release delete-asset v1 a.zip',
  'gh issue delete 3', 'gh secret delete TOKEN', 'gh secret remove TOKEN', 'gh variable delete X', 'gh run delete 1', 'gh project item-delete 1 --id x', 'gh repo deploy-key delete 1',
  'gh repo sync --force', 'gh.exe repo delete x', 'git status && gh repo delete x', 'bash -c "gh repo delete x"',
  'gh api -X DELETE repos/o/r', 'gh api -XDELETE repos/o/r', 'gh api repos/o/r --method DELETE', 'gh api repos/o/r --method=delete',
  'gh api -X PATCH repos/o/r/git/refs/heads/main -f sha=abc -F force=true', 'gh api repos/o/r/git/refs/heads/main --field=force=true',
  "gh api graphql -f query='mutation { deleteRef(input: {refId: \"x\"}) { clientMutationId } }'",
];
const allowed = [
  'gh pr create --title "delete old code" --body x', 'gh pr merge 3 --merge --delete-branch', 'gh pr checks --watch', 'gh release create v1 --verify-tag', 'gh repo view', 'gh repo sync',
  'gh issue view 3', 'gh issue list --search delete', 'gh search repos delete', 'gh cache delete --all', 'gh alias delete co', 'gh api repos/o/r', 'gh api -X PATCH repos/o/r -F force=false',
  'gh api repos/o/r/contents/delete.md', 'echo gh repo delete',
];

for (const isPowerShell of [false, true]) {
  test(`destructive gh commands are denied, the others are not (PowerShell: ${isPowerShell})`, () => {
    for (const command of denied) {
      if (isPowerShell && command.includes("'mutation")) continue;
      assert.match(findDenyReason(command, { isPowerShell }) || '', /blocked/, command);
    }
    for (const command of allowed) assert.equal(findDenyReason(command, { isPowerShell }), null, command);
  });
}

test('AI attribution is denied in the commit messages written through gh, not in other texts', () => {
  const attribution = 'Co-Authored-By: Claude <noreply@anthropic.com>';
  for (const command of [`gh pr merge 3 --squash --body "${attribution}"`, `gh api -X PUT repos/o/r/contents/a -f "message=${attribution}"`]) {
    assert.match(findAiAttributionReason(command, '.') || '', /attribution/, command);
  }
  for (const command of ['gh pr merge 3 --squash --body "fix parser"', 'gh pr create --body "Generated with Claude Code"']) {
    assert.equal(findAiAttributionReason(command, '.'), null, command);
  }
});
