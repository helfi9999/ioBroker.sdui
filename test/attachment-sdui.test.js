'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  SDUI_ATTACHMENT_HOST,
  downloadSduiPdf
} = require('../lib/attachment-sdui');

test('uses the fixed SDUI attachment hostname', () => {
  assert.equal(SDUI_ATTACHMENT_HOST, 's3.de.io.cloud.ovh.net');
});

test('rejects unauthorized download hosts without network access', async () => {
  let networkCalls = 0;

  function fakeRequest() {
    networkCalls++;
    throw new Error('Network access must not occur');
  }

  const rejected = [
    'https://example.com/file.pdf',
    'https://evil-s3.de.io.cloud.ovh.net/file.pdf',
    'http://s3.de.io.cloud.ovh.net/file.pdf',
    'https://127.0.0.1/file.pdf',
    'https://s3.de.io.cloud.ovh.net:8443/file.pdf',
    'https://user:pass@s3.de.io.cloud.ovh.net/file.pdf'
  ];

  for (const url of rejected) {
    await assert.rejects(
      downloadSduiPdf(url, fakeRequest),
      /Download URL not permitted/
    );
  }

  assert.equal(networkCalls, 0);
});
