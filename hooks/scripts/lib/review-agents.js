'use strict';

const REVIEW_AGENT_TYPES = ['cimosa:anti-cheat-judge', 'cimosa:reviewer-correctness', 'cimosa:reviewer-tests'];

const isReviewAgentType = (agentType) => REVIEW_AGENT_TYPES.includes(agentType);

module.exports = { REVIEW_AGENT_TYPES, isReviewAgentType };
