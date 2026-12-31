'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
  createSignedPdfRequest,
  verifySignedPdfRequest
} = require('../lib/attachment-ipc-auth');

const key = crypto.randomBytes(32);
const fields = {
  userId: 'system.user.testuser',
  newsId: '123',
  attachmentId: '456'
};

test('accepts a valid signed PDF request once', () => {
  const used = new Map();
  const request = createSignedPdfRequest(fields, key, 100000);

  assert.equal(verifySignedPdfRequest(request, key, used, 100001), true);
  assert.equal(verifySignedPdfRequest(request, key, used, 100002), false);
});

test('rejects modified PDF attachment IDs', () => {
  const request = createSignedPdfRequest(fields, key, 100000);

  assert.equal(
    verifySignedPdfRequest(
      {...request, attachmentId: '999'},
      key,
      new Map(),
      100001
    ),
    false
  );
});

test('rejects expired requests', () => {
  const request = createSignedPdfRequest(fields, key, 100000);

  assert.equal(
    verifySignedPdfRequest(request, key, new Map(), 131000),
    false
  );
});

test('rejects requests signed with another key', () => {
  const request = createSignedPdfRequest(fields, key, 100000);

  assert.equal(
    verifySignedPdfRequest(
      request,
      crypto.randomBytes(32),
      new Map(),
      100001
    ),
    false
  );
});

test('rejects invalid user and attachment IDs', () => {
  assert.throws(() =>
    createSignedPdfRequest({...fields, userId: 'admin'}, key)
  );

  assert.throws(() =>
    createSignedPdfRequest({...fields, newsId: '../private'}, key)
  );
});
