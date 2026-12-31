'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');

const { downloadNewsPdf } = require('../lib/attachment-service');

const signedUrl =
  'https://s3.de.io.cloud.ovh.net/document.pdf?signature=synthetic-secret';

const payload = {
  status: 'SUCCESS',
  data: [{
    id: 100,
    attachments: [{
      id: 200,
      extension: 'pdf',
      meta: { download_uri: signedUrl }
    }]
  }]
};

test('downloads selected PDF without sending SDUI bearer token', async () => {
  let requestOptions;

  function fakeRequest(options, callback) {
    requestOptions = options;

    const req = new EventEmitter();
    req.setTimeout = () => req;
    req.destroy = () => req;

    req.end = () => {
      process.nextTick(() => {
        const res = new PassThrough();
        res.statusCode = 200;
        res.headers = { 'content-type': 'application/pdf' };

        callback(res);
        res.end(Buffer.from('%PDF-1.4\nSynthetic test PDF'));
      });
    };

    return req;
  }

  const result = await downloadNewsPdf(
    payload,
    '100',
    '200',
    fakeRequest
  );

  assert.equal(result.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.equal(requestOptions.hostname, 's3.de.io.cloud.ovh.net');
  assert.equal(requestOptions.headers.Authorization, undefined);
  assert.equal(requestOptions.rejectUnauthorized, true);
});

test('rejects unknown attachment before network access', async () => {
  let called = false;

  function fakeRequest() {
    called = true;
    throw new Error('Network access not permitted');
  }

  await assert.rejects(
    downloadNewsPdf(payload, '100', '999', fakeRequest),
    /PDF attachment not found/
  );

  assert.equal(called, false);
});
