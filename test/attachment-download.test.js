'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  validateDownloadUrl
} = require('../lib/attachment-download');

const host = 'files.example.invalid';

test('accepts HTTPS download from allowed host', () => {
  const url = validateDownloadUrl(
    'https://files.example.invalid/document.pdf?signature=synthetic',
    host
  );

  assert.equal(url.hostname, host);
  assert.equal(url.protocol, 'https:');
});

test('rejects other hosts', () => {
  assert.throws(() =>
    validateDownloadUrl(
      'https://attacker.example.invalid/document.pdf',
      host
    )
  );
});

test('rejects insecure HTTP', () => {
  assert.throws(() =>
    validateDownloadUrl(
      'http://files.example.invalid/document.pdf',
      host
    )
  );
});

test('rejects embedded credentials', () => {
  assert.throws(() =>
    validateDownloadUrl(
      'https://user:secret@files.example.invalid/document.pdf',
      host
    )
  );
});

test('rejects custom ports and URL fragments', () => {
  assert.throws(() =>
    validateDownloadUrl(
      'https://files.example.invalid:8443/document.pdf',
      host
    )
  );

  assert.throws(() =>
    validateDownloadUrl(
      'https://files.example.invalid/document.pdf#fragment',
      host
    )
  );
});
