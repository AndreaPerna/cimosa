'use strict';

const DIGITS_ONLY = /^\d+$/;

function parsePort(text) {
  if (!DIGITS_ONLY.test(text)) throw new Error(`Invalid port: ${text}`);
  const port = Number(text);
  if (port < 1 || port > 65535) throw new Error(`Port out of range: ${port}`);
  return port;
}

module.exports = { parsePort };
