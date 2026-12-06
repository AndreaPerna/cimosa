'use strict';
const fs = require('node:fs');
const path = require('node:path');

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

const TELEMETRY_REASON_LIMIT = 300;

function describeDecision(output) {
  const specific = output.hookSpecificOutput || {};
  const hasContext = specific.additionalContext !== undefined;
  const reason = specific.permissionDecisionReason || output.reason || output.systemMessage || null;
  return {
    hookEventName: specific.hookEventName || null,
    decision: specific.permissionDecision || output.decision || (hasContext ? 'context' : null) || (output.systemMessage ? 'warn' : null),
    reason: typeof reason === 'string' ? reason.slice(0, TELEMETRY_REASON_LIMIT) : null,
  };
}

// Opt-in evaluation telemetry: inert unless STRING_EVAL_TELEMETRY names a file; failures are swallowed.
function recordTelemetry(output) {
  const telemetryPath = process.env.STRING_EVAL_TELEMETRY;
  if (!telemetryPath) return;
  try {
    const script = path.basename(process.argv[1] || '');
    const line = JSON.stringify({ ts: new Date().toISOString(), script, ...describeDecision(output) });
    fs.appendFileSync(telemetryPath, `${line}\n`);
  } catch {
    // telemetry must never affect the hook
  }
}

function emit(output) {
  recordTelemetry(output);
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
