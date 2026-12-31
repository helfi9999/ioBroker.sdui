'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {storePrivatePdf} = require('../lib/attachment-storage');
const {preparePrivatePdfRoot} = require('../lib/attachment-retention');
const {removeExpiredPdfDirectory} = require('../lib/attachment-cleanup');

const pdf = Buffer.from('%PDF-1.4\nSynthetic test PDF');
const RETENTION_MS = 15 * 60 * 1000;

async function withTemporaryRoot(run) {
  const parent = await fs.mkdtemp(
    path.join(os.tmpdir(), 'sdui-cleanup-test-')
  );

  try {
    const root = await preparePrivatePdfRoot(parent);
    await run(parent, root);
  } finally {
    // Cleanup only this test's own temporary directory.
    await fs.rm(parent, {recursive: true, force: true});
  }
}

test('does not delete a fresh PDF', async () => {
  await withTemporaryRoot(async (parent, root) => {
    const saved = await storePrivatePdf(pdf, root);

    await assert.rejects(
      removeExpiredPdfDirectory(parent, saved.directory),
      /PDF directory not eligible for cleanup/
    );

    assert.deepEqual(await fs.readFile(saved.filePath), pdf);
  });
});

test('deletes an expired PDF and its empty directory', async () => {
  await withTemporaryRoot(async (parent, root) => {
    const saved = await storePrivatePdf(pdf, root);

    const future = Date.now() + RETENTION_MS + 60000;

    assert.equal(
      await removeExpiredPdfDirectory(parent, saved.directory, future),
      true
    );

    await assert.rejects(
      fs.stat(saved.directory),
      {code: 'ENOENT'}
    );
  });
});

test('rejects manipulated PDF permissions', async () => {
  await withTemporaryRoot(async (parent, root) => {
    const saved = await storePrivatePdf(pdf, root);

    await fs.chmod(saved.filePath, 0o644);

    const future = Date.now() + RETENTION_MS + 60000;

    await assert.rejects(
      removeExpiredPdfDirectory(parent, saved.directory, future),
      /Unsafe PDF directory contents/
    );

    assert.deepEqual(await fs.readFile(saved.filePath), pdf);
  });
});

test('rejects directories outside the private PDF root', async () => {
  await withTemporaryRoot(async parent => {
    const saved = await storePrivatePdf(pdf, parent);
    const future = Date.now() + RETENTION_MS + 60000;

    await assert.rejects(
      removeExpiredPdfDirectory(parent, saved.directory, future),
      /Invalid PDF cleanup target/
    );

    assert.deepEqual(await fs.readFile(saved.filePath), pdf);
  });
});

test('rejects a symbolic link instead of the PDF file', async () => {
  await withTemporaryRoot(async (parent, root) => {
    const saved = await storePrivatePdf(pdf, root);
    const outsideFile = path.join(parent, 'outside.txt');

    await fs.writeFile(outsideFile, 'Must survive');
    await fs.unlink(saved.filePath);
    await fs.symlink(outsideFile, saved.filePath);

    const future = Date.now() + RETENTION_MS + 60000;

    await assert.rejects(
      removeExpiredPdfDirectory(parent, saved.directory, future),
      /Unsafe PDF directory contents/
    );

    assert.equal(
      await fs.readFile(outsideFile, 'utf8'),
      'Must survive'
    );
  });
});

test('rejects PDF directories containing extra files', async () => {
  await withTemporaryRoot(async (parent, root) => {
    const saved = await storePrivatePdf(pdf, root);

    await fs.writeFile(
      path.join(saved.directory, 'unexpected.txt'),
      'Synthetic'
    );

    const future = Date.now() + RETENTION_MS + 60000;

    await assert.rejects(
      removeExpiredPdfDirectory(parent, saved.directory, future),
      /Unsafe PDF directory contents/
    );

    assert.deepEqual(await fs.readFile(saved.filePath), pdf);
  });
});
