'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { selectNewsPdfUrl } = require('../lib/attachment-select');

const safeUrl = 'https://s3.de.io.cloud.ovh.net/file.pdf?signature=synthetic';

function response(file = {}) {
  return {
    status: 'SUCCESS',
    data: [{
      id: 100,
      attachments: [{
        id: 200,
        extension: 'pdf',
        ...file,
        meta: file.meta || { download_uri: safeUrl }
      }]
    }]
  };
}

test('selects PDF URL by news ID and attachment ID', () => {
  assert.equal(selectNewsPdfUrl(response(), '100', '200'), safeUrl);
});

test('rejects unknown news and attachment IDs', () => {
  assert.throws(() => selectNewsPdfUrl(response(), '101', '200'));
  assert.throws(() => selectNewsPdfUrl(response(), '100', '201'));
});

test('rejects attachments that are not PDFs', () => {
  assert.throws(() => selectNewsPdfUrl(
    response({ extension: 'jpg' }),
    '100',
    '200'
  ));
});

test('rejects unauthorized download hosts', () => {
  assert.throws(() => selectNewsPdfUrl(
    response({
      meta: { download_uri: 'https://example.com/file.pdf' }
    }),
    '100',
    '200'
  ));
});

test('rejects invalid IDs and malformed responses', () => {
  assert.throws(() => selectNewsPdfUrl(response(), '../100', '200'));
  assert.throws(() => selectNewsPdfUrl({}, '100', '200'));
});

test('does not expose signed URL in errors', () => {
  const secret = 'private-test-signature';

  assert.throws(
    () => selectNewsPdfUrl(
      response({
        meta: {
          download_uri: `https://example.com/file.pdf?token=${secret}`
        }
      }),
      '100',
      '200'
    ),
    error => {
      assert.doesNotMatch(error.message, /private-test-signature/);
      return true;
    }
  );
});
