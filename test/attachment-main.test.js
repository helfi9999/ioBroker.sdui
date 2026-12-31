'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadFetchNewsPdf(downloadMock) {
  const source = fs.readFileSync(
    require.resolve('../main'),
    'utf8'
  );

  const start = source.indexOf('  async fetchNewsPdf(');
  const end = source.indexOf('  async onStateChange(', start);

  assert.ok(start !== -1, 'PDF method missing');
  assert.ok(end > start, 'PDF method boundary missing');

  const method = source.slice(start, end);

  const Adapter = vm.runInNewContext(
    `class TestAdapter { ${method} }; TestAdapter`,
    {
      URL,
      require: name => {
        assert.equal(name, './lib/attachment-service');
        return {downloadNewsPdf: downloadMock};
      }
    }
  );

  return Adapter.prototype.fetchNewsPdf;
}

test('fetchNewsPdf uses authenticated SDUI news page 1', async () => {
  const calls = [];

  const payload = {
    status: 'SUCCESS',
    data: [{
      id: 100,
      attachments: [{
        id: 200,
        extension: 'pdf',
        meta: {
          download_uri:
            'https://s3.de.io.cloud.ovh.net/file.pdf?signature=synthetic'
        }
      }]
    }]
  };

  const fetchNewsPdf = loadFetchNewsPdf(
    async (received, newsId, attachmentId) => {
      assert.equal(received, payload);
      assert.equal(newsId, '100');
      assert.equal(attachmentId, '200');
      calls.push('download');
      return Buffer.from('%PDF-1.4\nSynthetic');
    }
  );

  const adapter = {
    stopping: false,
    newsUserId: '12345',
    ensureLogin: async () => {
      calls.push('login');
    },
    timetableRequest: async value => {
      calls.push('request');

      const url = new URL(value);
      assert.equal(url.origin, 'https://api.sdui.app');
      assert.equal(url.pathname, '/v1/users/12345/feed/news');
      assert.equal(url.searchParams.get('page'), '1');
      assert.equal(url.searchParams.get('search'), '');

      return payload;
    }
  };

  const result = await fetchNewsPdf.call(adapter, '100', '200');

  assert.equal(result.subarray(0, 5).toString(), '%PDF-');
  assert.deepEqual(calls, ['login', 'request', 'download']);

  await assert.rejects(
    fetchNewsPdf.call(adapter, '../100', '200'),
    /Invalid PDF download request/
  );

  assert.deepEqual(calls, ['login', 'request', 'download']);
});

test('fetchNewsPdf rejects requests during shutdown', async () => {
  const fetchNewsPdf = loadFetchNewsPdf(
    async () => {
      throw new Error('Download must not start');
    }
  );

  await assert.rejects(
    fetchNewsPdf.call({stopping: true}, '100', '200'),
    /Invalid PDF download request/
  );
});
