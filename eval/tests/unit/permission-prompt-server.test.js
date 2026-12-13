'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PERMISSION_PROMPT_TOOL } = require('../../lib/permission-prompt-server');

test('the prompt tool is named as the run flag expects', () => {
  assert.equal(PERMISSION_PROMPT_TOOL, 'mcp__evalpermissions__approve');
});
