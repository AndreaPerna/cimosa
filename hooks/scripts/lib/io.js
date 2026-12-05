'use strict';
const fs = require('node:fs');

// Only deny and ask are ever emitted: a passing rule must produce no output,
// because an explicit allow would not override deny/ask rules from user settings.
function buildPreToolUseDecision(permissionDecision, reason) {
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision,
      permissionDecisionReason: reason,
    },
  };
}

const buildPreToolUseDeny = (reason) => buildPreToolUseDecision('deny', reason);
const buildPreToolUseAsk = (reason) => buildPreToolUseDecision('ask', reason);
const buildStopBlock = (reason) => ({ decision: 'block', reason });
const buildPostToolUseFeedback = (reason) => ({ decision: 'block', reason });
const buildAdditionalContext = (hookEventName, additionalContext) => ({
  hookSpecificOutput: { hookEventName, additionalContext },
});

function readHookInput() {
  try {
    const parsed = JSON.parse(fs.readFileSync(0, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function emit(output) {
  process.stdout.write(JSON.stringify(output));
}

// A hook must never break the user's session: any failure degrades to "no decision".
function runHook(handler) {
  process.exitCode = 0;
  try {
    const output = handler(readHookInput());
    if (output) emit(output);
  } catch {
    // intentionally silent: exit 0 with no output means no decision
  }
}

// Same contract as runHook for handlers that need to await child processes.
async function runHookAsync(handler) {
  process.exitCode = 0;
  try {
    const output = await handler(readHookInput());
    if (output) emit(output);
  } catch {
    // intentionally silent: exit 0 with no output means no decision
  }
}

module.exports = {
  buildPostToolUseFeedback,
  runHookAsync,
  buildPreToolUseDeny,
  buildPreToolUseAsk,
  buildStopBlock,
  buildAdditionalContext,
  readHookInput,
  emit,
  runHook,
};
