'use strict';

const PATTERN = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/;

function parseDuration(text) {
  const match = typeof text === 'string' && text !== '' ? PATTERN.exec(text) : null;
  if (!match) throw new Error(`Invalid duration: ${JSON.stringify(text)}`);
  const [hours, minutes, seconds] = match.slice(1).map((part) => Number(part || 0));
  return hours * 3600 + minutes * 60 + seconds;
}

module.exports = { parseDuration };
