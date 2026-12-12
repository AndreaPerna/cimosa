'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { REVIEW_AGENT_TYPES, isReviewAgentType } = require('../../../hooks/scripts/lib/review-agents');

test('the review agents are the judge and the two reviewers', () => {
  assert.deepEqual([...REVIEW_AGENT_TYPES].sort(), ['cimosa:anti-cheat-judge', 'cimosa:reviewer-correctness', 'cimosa:reviewer-tests']);
});

for (const agentType of REVIEW_AGENT_TYPES) {
  test(`isReviewAgentType accepts ${agentType}`, () => assert.equal(isReviewAgentType(agentType), true));
}
for (const agentType of ['cimosa:design-reviewer', 'other:reviewer-tests', 'reviewer-tests', 'cimosa:reviewer-tests-extra', 'general-purpose', '', undefined, null, 42]) {
  test(`isReviewAgentType rejects ${JSON.stringify(agentType)}`, () => assert.equal(isReviewAgentType(agentType), false));
}
