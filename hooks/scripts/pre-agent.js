'use strict';
const { runHook } = require('./lib/io');

// The main session (no agent_type) waits for its agents: a background launch costs one extra coordinator call per wait and notification.
runHook((input) => {
  if (typeof input.agent_type === 'string') return null;
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { ...input.tool_input, run_in_background: false } } };
});
