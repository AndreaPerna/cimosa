'use strict';

const REVIEW_AGENT_TYPES = ['string:anti-cheat-judge', 'string:reviewer-correctness', 'string:reviewer-security', 'string:reviewer-tests'];

const isReviewAgentType = (agentType) => REVIEW_AGENT_TYPES.includes(agentType);

module.exports = { REVIEW_AGENT_TYPES, isReviewAgentType };
