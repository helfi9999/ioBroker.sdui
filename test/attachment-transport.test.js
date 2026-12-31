'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { requestPdfSecure } = require('../lib/attachment-transport');

const host = 'files.example.invalid';
const url = `https://${host}/document.pdf?signature=synthetic`;

function mockRequest(status, contentType, content) {
  let options;

  function request(opts, callback) {
    options = opts;

    const req = new EventEmitter();
    req.setTimeout = () => req;
    req.destroy = () => req;

    req.end = () => {
      process.nextTick(() => {
        const res = new PassThrough();
        res.statusCode = status;
        res.headers = { 'content-type': contentType };
        res.destroy = () => {
          res.complete = false;
          PassThrough.prototype.destroy.call(res);
        };

        callback(res);

        if (status === 200 && contentType === 'application/pdf') {
          res.end(content);
        }
      });
    };

    return req;
  }

  return { request, getOptions: () => options };
}

test('uses controlled DNS lookup and TLS verification', async () => {
  const mock = mockRequest(
    200, 'application/pdf', Buffer.from('%PDF-1.4\nTest')
  );

  const result = await requestPdfSecure(url, host, mock.request);

  assert.equal(result.subarray(0, 5).toString(), '%PDF-');
  assert.equal(mock.getOptions().hostname, host);
  assert.equal(mock.getOptions().servername, host);
  assert.equal(mock.getOptions().rejectUnauthorized, true);
  assert.equal(mock.getOptions().agent, false);
  assert.equal(typeof mock.getOptions().lookup, 'function');
  assert.equal(mock.getOptions().headers.Authorization, undefined);
});

test('rejects HTTP redirects', async () => {
  const mock = mockRequest(302, 'text/html', '');

  await assert.rejects(
    requestPdfSecure(url, host, mock.request),
    /Secure PDF request failed/
  );
});

test('rejects non-PDF content type', async () => {
  const mock = mockRequest(200, 'text/html', '');

  await assert.rejects(
    requestPdfSecure(url, host, mock.request),
    /Secure PDF request failed/
  );
});

test('rejects invalid PDF signature', async () => {
  const mock = mockRequest(200, 'application/pdf', 'Not a PDF');

  await assert.rejects(
    requestPdfSecure(url, host, mock.request),
    /Secure PDF request failed/
  );
});

test('rejects PDF body larger than 10 MB', async () => {
  const oversized = Buffer.alloc(10 * 1024 * 1024 + 1);
  oversized.write('%PDF-1.4');

  const mock = mockRequest(
    200,
    'application/pdf',
    oversized
  );

  await assert.rejects(
    requestPdfSecure(url, host, mock.request),
    /Secure PDF request failed/
  );
});

test('rejects request timeout without leaking URL', async () => {
  function request(_options, _callback) {
    const req = new EventEmitter();

    req.setTimeout = (_ms, handler) => {
      process.nextTick(handler);
      return req;
    };

    req.destroy = () => req;
    req.end = () => {};

    return req;
  }

  await assert.rejects(
    requestPdfSecure(url, host, request),
    err => {
      assert.equal(err.message, 'Secure PDF request failed');
      assert.doesNotMatch(err.message, /synthetic|signature/);
      return true;
    }
  );
});

test('rejects network connection errors without leaking URL', async () => {
  function request(_options, _callback) {
    const req = new EventEmitter();

    req.setTimeout = () => req;
    req.destroy = () => req;

    req.end = () => {
      process.nextTick(() => {
        req.emit('error', new Error('Simulated connection failure'));
      });
    };

    return req;
  }

  await assert.rejects(
    requestPdfSecure(url, host, request),
    err => {
      assert.equal(err.message, 'Secure PDF request failed');
      assert.doesNotMatch(err.message, /synthetic|signature/);
      return true;
    }
  );
});
