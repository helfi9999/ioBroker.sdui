'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');

const {pruneUsedNonces} = require('../lib/attachment-ipc-replay');

test('removes expired replay identifiers', () => {
  const used = new Map([
    ['expired', 100000],
    ['fresh', 140000]
  ]);

  assert.equal(pruneUsedNonces(used, 145000), true);
  assert.equal(used.has('expired'), false);
  assert.equal(used.has('fresh'), true);
});

test('rejects a full replay cache', () => {
  const used = new Map();

  for (let i = 0; i < 4096; i++) {
    used.set(String(i), 145000);
  }

  assert.equal(pruneUsedNonces(used, 145001), false);
});

test('rejects invalid replay state', () => {
  assert.equal(pruneUsedNonces(new Set()), false);
});
