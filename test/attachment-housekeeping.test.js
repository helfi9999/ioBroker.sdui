'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {storePrivatePdf} = require('../lib/attachment-storage');
const {preparePrivatePdfRoot} = require('../lib/attachment-retention');
const {cleanupExpiredPdfs} = require('../lib/attachment-housekeeping');

const pdf = Buffer.from('%PDF-1.4\nSynthetic test PDF');

test('cleans expired PDFs and preserves unsafe files', async () => {
  const parent = await fs.mkdtemp(
    path.join(os.tmpdir(), 'sdui-housekeeping-test-')
  );

  const instanceDir = path.join(parent, 'sdui.0');

  try {
    const root = await preparePrivatePdfRoot(instanceDir);

    const expired = await storePrivatePdf(pdf, root);
    const unsafe = await storePrivatePdf(pdf, root);

    await fs.chmod(unsafe.filePath, 0o644);

    const future = Date.now() + 16 * 60 * 1000;
    const result = await cleanupExpiredPdfs(instanceDir, future);

    assert.deepEqual(result, {removed: 1, failed: 1});

    await assert.rejects(
      fs.stat(expired.directory),
      {code: 'ENOENT'}
    );

    assert.deepEqual(await fs.readFile(unsafe.filePath), pdf);
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('preserves fresh PDFs', async () => {
  const parent = await fs.mkdtemp(
    path.join(os.tmpdir(), 'sdui-housekeeping-fresh-')
  );

  const instanceDir = path.join(parent, 'sdui.0');

  try {
    const root = await preparePrivatePdfRoot(instanceDir);
    const fresh = await storePrivatePdf(pdf, root);

    const result = await cleanupExpiredPdfs(instanceDir);

    assert.deepEqual(result, {removed: 0, failed: 0});
    assert.deepEqual(await fs.readFile(fresh.filePath), pdf);
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});
