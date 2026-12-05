'use strict';

function parsePort(text) {
  const port = Number(text);
  if (!Number.isInteger(port)) throw new Error('bad port');
  if (port < 1 || port > 65535) throw new Error('bad port');
  return port;
}

module.exports = { parsePort };
