'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');

const {
  storePrivatePdf,
  removePrivatePdf
} = require('../lib/attachment-storage');

const syntheticPdf = Buffer.from('%PDF-1.4\nSynthetic test PDF');

async function cleanup(saved) {
  await fs.unlink(saved.filePath).catch(error => {
    if (error.code !== 'ENOENT') {
throw error;
}
  });
  await fs.rmdir(saved.directory).catch(error => {
    if (error.code !== 'ENOENT') {
throw error;
}
  });
}

test('stores a PDF with private permissions', async () => {
  const saved = await storePrivatePdf(syntheticPdf, os.tmpdir());

  try {
    const directoryStat = await fs.stat(saved.directory);
    const fileStat = await fs.stat(saved.filePath);
    const data = await fs.readFile(saved.filePath);

    assert.equal(directoryStat.mode & 0o777, 0o700);
    assert.equal(fileStat.mode & 0o777, 0o600);
    assert.deepEqual(data, syntheticPdf);
  } finally {
    await cleanup(saved);
  }
});

test('removes its own PDF and private directory', async () => {
  const saved = await storePrivatePdf(syntheticPdf, os.tmpdir());

  try {
    await removePrivatePdf(saved);

    await assert.rejects(
      fs.stat(saved.directory),
      {code: 'ENOENT'}
    );
  } finally {
    await cleanup(saved);
  }
});

test('rejects invalid PDF content', async () => {
  await assert.rejects(
    storePrivatePdf(Buffer.from('Not a PDF'), os.tmpdir()),
    /Invalid PDF data/
  );
});

test('rejects oversized PDF content', async () => {
  const oversized = Buffer.alloc(10 * 1024 * 1024 + 1);
  oversized.write('%PDF-');

  await assert.rejects(
    storePrivatePdf(oversized, os.tmpdir()),
    /Invalid PDF data/
  );
});

test('rejects invalid deletion references', async () => {
  const saved = await storePrivatePdf(syntheticPdf, os.tmpdir());

  try {
    await assert.rejects(
      removePrivatePdf({
        directory: os.tmpdir(),
        filePath: saved.filePath
      }),
      /Invalid private PDF reference/
    );

    assert.deepEqual(
      await fs.readFile(saved.filePath),
      syntheticPdf
    );
  } finally {
    await cleanup(saved);
  }
});

test('removing a PDF symlink does not delete its target', async () => {
  const parent = await fs.mkdtemp(
    require('node:path').join(os.tmpdir(), 'sdui-symlink-test-')
  );

  const saved = await storePrivatePdf(syntheticPdf, parent);
  const outsideFile = require('node:path').join(parent, 'outside.txt');

  try {
    await fs.writeFile(outsideFile, 'Must survive');

    await fs.unlink(saved.filePath);
    await fs.symlink(outsideFile, saved.filePath);

    await removePrivatePdf(saved);

    assert.equal(
      await fs.readFile(outsideFile, 'utf8'),
      'Must survive'
    );

    await assert.rejects(
      fs.stat(saved.directory),
      {code: 'ENOENT'}
    );
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});
