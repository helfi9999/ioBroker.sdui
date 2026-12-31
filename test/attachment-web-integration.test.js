'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const SduiPdfWebExtension = require('../lib/web');
const {storePrivatePdf} = require('../lib/attachment-storage');
const {createIpcKey} = require('../lib/attachment-ipc-key');

async function fixture(t) {
  const base = await fs.mkdtemp(
    path.join(os.tmpdir(), 'sdui-http-integration-')
  );

  t.after(async () => {
    await fs.rm(base, {recursive: true, force: true});
  });

  const instanceDir = path.join(base, 'sdui.0');
  const root = path.join(instanceDir, 'private-pdfs');

  await fs.mkdir(instanceDir, {mode: 0o700});
  await fs.mkdir(root, {mode: 0o700});
  await createIpcKey(root);

  return {instanceDir, root};
}

async function invoke(instanceDir, reply) {
  let handler;
  let sentMessage;
  const headers = {};
  let statusCode;
  let responseBody;

  const app = {
    get(_route, callback) {
      handler = callback;
    }
  };

  const adapter = {
    namespace: 'web.1',
    async sendToAsync(target, command, message) {
      assert.equal(target, 'sdui.0');
      assert.equal(command, 'requestPrivatePdf');
      sentMessage = message;
      return reply;
    }
  };

  new SduiPdfWebExtension(
    null,
    {auth: true, secure: true},
    adapter,
    {
      _id: 'system.adapter.sdui.0',
      webInstance: 'web.1',
      pdfWebInstance: 'web.1',
      pdfAllowedUsers: ['system.user.admin'],
      pdfIpcEnabled: true,
      pdfTargetInstance: 'sdui.0'
    },
    app
  );

  assert.equal(typeof handler, 'function');

  const response = {
    set(name, value) {
      headers[name] = value;
      return this;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    send(body) {
      responseBody = body;
      return this;
    }
  };

  // Only the adapter-core path resolver is mocked.
  // No real ioBroker instance is contacted.
  const originalLoad = Module._load;

  Module._load = function(request, parent, isMain) {
    if (request === '@iobroker/adapter-core') {
      return {
        getAbsoluteInstanceDataDir() {
          return instanceDir;
        }
      };
    }

    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    await handler(
      {
        user: 'admin',
        isAuthenticated: () => true,
        params: {
          newsId: '123',
          attachmentId: '456'
        }
      },
      response
    );
  } finally {
    Module._load = originalLoad;
  }

  return {headers, statusCode, responseBody, sentMessage};
}

test('authorized HTTP download delivers and removes PDF', async t => {
  const f = await fixture(t);
  const pdf = Buffer.from('%PDF-1.4\nIntegration test\n%%EOF\n');
  const saved = await storePrivatePdf(pdf, f.root);

  const result = await invoke(f.instanceDir, {
    authorized: true,
    available: true,
    directoryId: path.basename(saved.directory),
    fileId: path.basename(saved.filePath)
  });

  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.responseBody, pdf);
  assert.equal(result.headers['Content-Type'], 'application/pdf');
  assert.equal(result.headers['Cache-Control'], 'no-store');
  assert.equal(result.sentMessage.userId, 'system.user.admin');
  assert.equal(result.sentMessage.newsId, '123');
  assert.equal(result.sentMessage.attachmentId, '456');

  await assert.rejects(
    fs.stat(saved.filePath),
    {code: 'ENOENT'}
  );
});

test('rejected IPC response never delivers a PDF', async t => {
  const f = await fixture(t);

  const result = await invoke(f.instanceDir, {
    authorized: false,
    available: false
  });

  assert.equal(result.statusCode, 503);
  assert.equal(Buffer.isBuffer(result.responseBody), false);
  assert.equal(result.headers['Cache-Control'], 'no-store');
});

test('invalid file identifiers never deliver a PDF', async t => {
  const f = await fixture(t);

  const result = await invoke(f.instanceDir, {
    authorized: true,
    available: true,
    directoryId: '../outside',
    fileId: 'secret.pdf'
  });

  assert.equal(result.statusCode, 503);
  assert.equal(Buffer.isBuffer(result.responseBody), false);
});
