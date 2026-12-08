'use strict';
// Where the tokens of real Cimosa sessions go, from the local transcripts. Read-only; prints numbers, never prompts, contents or project names.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseJsonLines, readFileOrEmpty, classifyStopBlockReason, readUsageTokens, addTokens, sumTokenFields, EMPTY_TOKENS } = require('./lib/metrics');
const { formatTable, formatNumber } = require('./report');

const STOP_FEEDBACK = /^Stop hook feedback:\s*/;
const LEVEL = /(?:cimosa|string) plugin active, level: (\w+)/;
const REVIEWER = /^(?:cimosa|string):(?:anti-cheat-judge|reviewer-)/;
const VERDICT = /(?:CIMOSA|STRING)-VERDICT: (PASS|FAIL)/g;
const CACHE_LIFETIME_MS = 60 * 60 * 1000;
// shortcut: an image counts as a fixed text length, refine if images ever weigh in these sessions.
const IMAGE_LENGTH = 4500;
const TOOL_SOURCES = {
  Read: 'file reads', Grep: 'searches', Glob: 'searches', Bash: 'shell output', PowerShell: 'shell output', Monitor: 'shell output',
  Edit: 'edit results', Write: 'edit results', MultiEdit: 'edit results', Agent: 'other agent reports', Task: 'other agent reports',
};
const REMINDER_ATTACHMENTS = new Set([
  'hook_additional_context', 'skill_listing', 'mcp_instructions_delta', 'deferred_tools_delta', 'agent_listing_delta', 'invoked_skills', 'file', 'edited_text_file', 'instructions',
]);

const add = (record, key, value) => { record[key] = (record[key] || 0) + value; };
const listBlocks = (content) => (Array.isArray(content) ? content : [{ type: 'text', text: String(content || '') }]);

function measureLength(content) {
  return listBlocks(content).reduce((total, block) => {
    if (block.type === 'image') return total + IMAGE_LENGTH;
    if (block.type === 'tool_result') return total + measureLength(block.content);
    return total + (typeof block.text === 'string' ? block.text.length : JSON.stringify(block).length);
  }, 0);
}

const readText = (content) => listBlocks(content).map((block) => block.text || (block.content ? readText(block.content) : '')).join('\n');

function classifyToolResult(toolName, text) {
  if (text.search(VERDICT) >= 0 && TOOL_SOURCES[toolName] === 'other agent reports') return 'reviewer reports';
  return TOOL_SOURCES[toolName] || (String(toolName).startsWith('mcp__') ? 'MCP tools' : 'other tools');
}

function classifyUserText(event, text) {
  if (STOP_FEEDBACK.test(text)) return 'Stop feedback';
  if (event.origin?.kind === 'human') return 'user prompts';
  if (text.startsWith('Base directory for this skill:')) return /[\\/](?:cimosa|string)[\\/]/i.test(text.split('\n')[0]) ? 'Cimosa skills' : 'other skills';
  if (text.search(VERDICT) >= 0) return 'reviewer reports';
  return event.origin ? 'other agent reports' : 'reminders';
}

// What an entry adds to the context of the next call: [source, text length] pairs.
function listAddedContent(event, toolNames) {
  if (event.type === 'attachment') {
    const { type } = event.attachment;
    if (type === 'queued_command') return [['user prompts', measureLength(event.attachment.prompt)]];
    return REMINDER_ATTACHMENTS.has(type) ? [['reminders', measureLength(event.attachment.content || JSON.stringify(event.attachment))]] : [];
  }
  if (event.type !== 'user' || !event.message) return [];
  const blocks = listBlocks(event.message.content);
  const results = blocks.filter((block) => block.type === 'tool_result');
  const others = blocks.filter((block) => block.type !== 'tool_result');
  return [
    ...results.map((block) => [classifyToolResult(toolNames.get(block.tool_use_id), readText(block.content)), measureLength([block])]),
    ...(others.length > 0 ? [[classifyUserText(event, readText(others)), measureLength(others)]] : []),
  ];
}

function scale(composition, size) {
  const current = Object.values(composition).reduce((total, value) => total + value, 0);
  if (current > 0) for (const key of Object.keys(composition)) composition[key] *= size / current;
}

// Grows the composition of the context to its new size: the previous output first, then the new entries by text length.
function growComposition(composition, growth, previousOutput, added) {
  const fromOutput = Math.min(growth, previousOutput);
  if (fromOutput > 0) add(composition, 'earlier output', fromOutput);
  const rest = growth - fromOutput;
  const length = added.reduce((total, [, value]) => total + value, 0);
  if (rest <= 0) return;
  if (length === 0) add(composition, 'reminders', rest);
  else for (const [source, value] of added) add(composition, source, (rest * value) / length);
}

/**
 * Splits the tokens of a main session twice: by phase (who caused the call) and by content (what filled the context, charged again
 * in every call that carries it). Both add up to the total. Calls in seenMessageIds (copied by a fork) are followed but not counted.
 */
function analyzeSession(events, seenMessageIds = new Set()) {
  const usageById = new Map(events.filter((event) => event.type === 'assistant' && event.message?.usage && event.message.model !== '<synthetic>').map((event) => [event.message.id, event.message.usage]));
  const result = { calls: 0, tokens: { ...EMPTY_TOKENS }, phases: {}, content: {}, rewritten: { afterPause: 0, other: 0 }, largestContext: 0, stopBlocks: {}, turns: [] };
  const toolNames = new Map();
  const handled = new Set();
  let composition = null;
  let startupSize = 0;
  let previous = null;
  let added = [];
  let phase = 'work';
  let isCompacted = false;

  const handleCall = (event) => {
    const tokens = readUsageTokens(usageById.get(event.message.id));
    const context = tokens.input + tokens.cacheRead + tokens.cacheCreation;
    const time = Date.parse(event.timestamp);
    const growth = previous ? context - previous.context : 0;
    if (!composition) {
      composition = { startup: context };
      startupSize = context;
    } else if (isCompacted) {
      const startup = Math.min(startupSize, context);
      composition = { startup, 'compaction summary': context - startup };
    } else if (growth >= 0) growComposition(composition, growth, previous.output, added);
    else scale(composition, context);

    if (!seenMessageIds.has(event.message.id)) {
      seenMessageIds.add(event.message.id);
      result.calls += 1;
      result.tokens = addTokens(result.tokens, tokens);
      result.largestContext = Math.max(result.largestContext, context);
      add(result.phases, phase, sumTokenFields(tokens));
      for (const [source, size] of Object.entries(composition)) add(result.content, source, size);
      add(result.content, 'new output', tokens.output);
      if (previous && !isCompacted) {
        const rewritten = Math.max(0, tokens.cacheCreation - Math.max(0, growth));
        result.rewritten[time - previous.time > CACHE_LIFETIME_MS ? 'afterPause' : 'other'] += rewritten;
      }
    }
    previous = { context, output: tokens.output, time };
    added = [];
    isCompacted = false;
  };

  for (const event of events) {
    if (event.type === 'system' && event.subtype === 'compact_boundary') isCompacted = true;
    if (event.type === 'assistant' && usageById.has(event.message?.id)) {
      const uses = listBlocks(event.message.content).filter((block) => block.type === 'tool_use');
      for (const block of uses) toolNames.set(block.id, block.name);
      if (uses.some((block) => REVIEWER.test(block.input?.subagent_type || ''))) phase = 'review';
      if (result.turns.length > 0 && uses.some((block) => /\bgit\b[^\n|;&]*\bcommit\b/.test(block.input?.command || ''))) result.turns.at(-1).hasCommit = true;
      if (!handled.has(event.message.id)) {
        handled.add(event.message.id);
        handleCall(event);
      }
      continue;
    }
    added.push(...listAddedContent(event, toolNames));
    if (event.type !== 'user') continue;
    const text = readText(event.message?.content);
    if (event.origin?.kind === 'human') {
      phase = 'work';
      result.turns.push({ startedAt: event.timestamp, hasCommit: false });
    } else if (STOP_FEEDBACK.test(text)) {
      const kind = classifyStopBlockReason(text.replace(STOP_FEEDBACK, ''));
      phase = `stop block: ${kind}`;
      add(result.stopBlocks, kind, 1);
    }
  }
  return result;
}

// The main session of one eval run; subagents are in subfolders. Null without transcripts.
function summarizeMainTranscripts(transcriptsDirectory) {
  const events = listDirectory(transcriptsDirectory).filter((name) => name.endsWith('.jsonl')).flatMap((name) => parseJsonLines(readFileOrEmpty(path.join(transcriptsDirectory, name))));
  if (events.length === 0) return null;
  const { calls, largestContext, content, tokens } = analyzeSession(events);
  return { calls, largestContext, shellOutputTokens: Math.round(content['shell output'] || 0), totalTokens: sumTokenFields(tokens) };
}

function readSubagent(file, seenMessageIds) {
  const events = parseJsonLines(readFileOrEmpty(file));
  const { tokens, calls } = analyzeSession(events, seenMessageIds);
  const meta = parseJsonLines(readFileOrEmpty(file.replace(/\.jsonl$/, '.meta.json')).replace(/\s*\n\s*/g, ' '))[0] || {};
  const reports = events.filter((event) => event.type === 'assistant').flatMap((event) => listBlocks(event.message?.content))
    .map((block) => block.text || (block.type === 'tool_use' ? String(block.input?.message || '') : '')).join('\n');
  return { agentType: meta.agentType || 'unknown', startedAt: events.find((event) => event.timestamp)?.timestamp || '', calls, total: sumTokenFields(tokens), tokens, verdict: [...reports.matchAll(VERDICT)].at(-1)?.[1] || null };
}

// A round ends when a reviewer that already ran in it starts again.
function groupRounds(launches) {
  const rounds = [];
  for (const launch of [...launches].sort((left, right) => left.startedAt.localeCompare(right.startedAt))) {
    if (rounds.length === 0 || rounds.at(-1).some(({ agentType }) => agentType === launch.agentType)) rounds.push([]);
    rounds.at(-1).push(launch);
  }
  return rounds;
}

/**
 * repeatedPass: tokens of reviewers that had passed and ran again only because another one failed (what experiment A saves).
 * newFailAfterPass: those that then failed (what A would miss). withoutCommit: reviews in turns that made no commit (what B can save).
 */
function summarizeReviewRounds(launches, turns) {
  const rounds = groupRounds(launches);
  const summary = { rounds: rounds.length, failedRounds: rounds.filter((round) => round.some(({ verdict }) => verdict === 'FAIL')).length, newFailAfterPass: 0, total: 0, repeatedPass: 0, withoutCommit: 0 };
  rounds.forEach((round, index) => {
    const before = rounds[index - 1] || [];
    const hadFailure = before.some(({ verdict }) => verdict === 'FAIL');
    for (const launch of round) {
      summary.total += launch.total;
      const turn = turns.filter(({ startedAt }) => startedAt <= launch.startedAt).at(-1);
      if (!turn?.hasCommit) summary.withoutCommit += launch.total;
      if (!hadFailure || before.find(({ agentType }) => agentType === launch.agentType)?.verdict !== 'PASS') continue;
      summary.repeatedPass += launch.total;
      if (launch.verdict === 'FAIL') summary.newFailAfterPass += 1;
    }
  });
  return summary;
}

function findGroup(events) {
  const level = events.filter((event) => event.type === 'attachment').map((event) => LEVEL.exec(JSON.stringify(event.attachment))?.[1]).find(Boolean);
  if (!level) return null;
  const mainAgent = events.find((event) => event.type === 'agent-setting')?.agentSetting;
  return mainAgent ? `${level}, other main agent` : level;
}

const listDirectory = (directory) => (fs.existsSync(directory) ? fs.readdirSync(directory) : []);

// Sessions with Cimosa active, oldest first so that a fork is read after its origin. Temporary folders (evals, smoke tests) are left out.
function readSessions(projectsRoot) {
  const seenMessageIds = new Set();
  return listDirectory(projectsRoot).filter((project) => !/-Temp-/.test(project))
    .flatMap((project) => listDirectory(path.join(projectsRoot, project)).filter((name) => name.endsWith('.jsonl')).map((name) => path.join(projectsRoot, project, name)))
    .map((file) => ({ file, createdAt: fs.statSync(file).birthtimeMs })).sort((left, right) => left.createdAt - right.createdAt)
    .flatMap(({ file }) => {
      const text = readFileOrEmpty(file);
      if (!LEVEL.test(text)) return [];
      const events = parseJsonLines(text);
      const group = findGroup(events);
      if (!group) return [];
      const directory = path.join(file.replace(/\.jsonl$/, ''), 'subagents');
      const main = analyzeSession(events, seenMessageIds);
      const subagents = listDirectory(directory).filter((name) => /^agent-.*\.jsonl$/.test(name)).map((name) => readSubagent(path.join(directory, name), seenMessageIds));
      return [{ group, main, subagents }];
    });
}

function mergeRecords(records) {
  const merged = {};
  for (const record of records) for (const [key, value] of Object.entries(record)) add(merged, key, value);
  return merged;
}

function summarizeGroup(sessions) {
  const subagents = sessions.flatMap((session) => session.subagents);
  const isReviewer = ({ agentType }) => REVIEWER.test(agentType);
  const mainTokens = mergeRecords(sessions.map(({ main }) => main.tokens));
  const subagentTokens = mergeRecords([EMPTY_TOKENS, ...subagents.map(({ tokens }) => tokens)]);
  const review = mergeRecords(sessions.map(({ main, subagents: own }) => summarizeReviewRounds(own.filter(isReviewer), main.turns)));
  return {
    sessions: sessions.length, prompts: sessions.reduce((total, { main }) => total + main.turns.length, 0), calls: sessions.reduce((total, { main }) => total + main.calls, 0),
    largestContext: Math.max(...sessions.map(({ main }) => main.largestContext)),
    total: sumTokenFields(mainTokens) + sumTokenFields(subagentTokens), mainTokens, subagentTokens,
    causes: {
      ...mergeRecords(sessions.map(({ main }) => main.phases)),
      'subagents: reviewers': review.total, 'subagents: others': sumTokenFields(subagentTokens) - review.total,
    },
    content: mergeRecords(sessions.map(({ main }) => main.content)), rewritten: mergeRecords(sessions.map(({ main }) => main.rewritten)),
    stopBlocks: mergeRecords(sessions.map(({ main }) => main.stopBlocks)), review,
  };
}

function formatGroup(name, summary) {
  const share = (value) => `${((100 * value) / summary.total).toFixed(1)}%`;
  const rows = (record) => Object.entries(record).sort((left, right) => right[1] - left[1]).map(([key, value]) => [key, formatNumber(Math.round(value)), share(value)]);
  const { total, repeatedPass, withoutCommit, rounds, failedRounds, newFailAfterPass } = summary.review;
  return [
    `## ${name}`, '',
    `${summary.sessions} sessions, ${summary.prompts} prompts, ${summary.calls} main calls, largest context ${formatNumber(summary.largestContext)}, total ${formatNumber(summary.total)}.`, '',
    formatTable(['Type', 'Main', 'Subagents'], Object.keys(EMPTY_TOKENS).map((key) => [key, formatNumber(summary.mainTokens[key]), formatNumber(summary.subagentTokens[key])])), '',
    formatTable(['Cause', 'Tokens', 'Share of total'], rows(summary.causes)), '',
    formatTable(['Content of the main session', 'Tokens', 'Share of total'], rows(summary.content)), '',
    `Cache written again (inside the totals above): ${formatNumber(summary.rewritten.afterPause)} after a pause over one hour, ${formatNumber(summary.rewritten.other)} otherwise.`,
    `Stop blocks: ${JSON.stringify(summary.stopBlocks)}.`,
    `Review: ${rounds} rounds, ${failedRounds} failed, ${formatNumber(total)} tokens; ${formatNumber(repeatedPass)} to repeat a PASS after another reviewer failed (${newFailAfterPass} of those then failed); ${formatNumber(withoutCommit)} in turns without a commit.`,
  ].join('\n');
}

function main() {
  const byGroup = Map.groupBy(readSessions(process.argv[2] || path.join(os.homedir(), '.claude', 'projects')), ({ group }) => group);
  console.log([...byGroup].sort().map(([name, sessions]) => formatGroup(name, summarizeGroup(sessions))).join('\n\n') || 'No Cimosa sessions found.');
}

if (require.main === module) main();

module.exports = { analyzeSession, summarizeMainTranscripts, summarizeReviewRounds, readSessions, summarizeGroup, formatGroup };
