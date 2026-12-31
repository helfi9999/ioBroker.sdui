'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {preparePrivatePdfRoot} =
  require('../lib/attachment-retention');

async function temporaryParent() {
  return fs.mkdtemp(
    path.join(os.tmpdir(), 'sdui-retention-test-')
  );
}

test('creates a private PDF root with permissions 0700', async () => {
  const parent = await temporaryParent();

  try {
    const root = await preparePrivatePdfRoot(parent);
    const stat = await fs.lstat(root);

    assert.equal(stat.isDirectory(), true);
    assert.equal(stat.mode & 0o777, 0o700);
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('accepts an existing secure PDF root', async () => {
  const parent = await temporaryParent();

  try {
    const first = await preparePrivatePdfRoot(parent);
    const second = await preparePrivatePdfRoot(parent);

    assert.equal(second, first);
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('rejects a symbolic link as PDF root', async () => {
  const parent = await temporaryParent();

  try {
    const root = path.join(parent, 'private-pdfs');
    await fs.symlink(parent, root);

    await assert.rejects(
      preparePrivatePdfRoot(parent),
      /Unsafe private PDF directory/
    );
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('rejects unsafe directory permissions', async () => {
  const parent = await temporaryParent();

  try {
    const root = path.join(parent, 'private-pdfs');

    await fs.mkdir(root, {mode: 0o755});
    await fs.chmod(root, 0o755);

    await assert.rejects(
      preparePrivatePdfRoot(parent),
      /Unsafe private PDF directory/
    );
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('rejects relative instance data paths', async () => {
  await assert.rejects(
    preparePrivatePdfRoot('../unsafe'),
    /Invalid instance data directory/
  );
});

test('detects an expired private PDF directory', async () => {
  const parent = await temporaryParent();

  try {
    const root = await preparePrivatePdfRoot(parent);
    const directory = await fs.mkdtemp(
      path.join(root, 'sdui-pdf-')
    );

    const {findExpiredPdfDirectories} =
      require('../lib/attachment-retention');

    const future = Date.now() + 16 * 60 * 1000;
    const expired = await findExpiredPdfDirectories(parent, future);

    assert.ok(expired.includes(directory));
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('does not expire a fresh private PDF directory', async () => {
  const parent = await temporaryParent();

  try {
    const root = await preparePrivatePdfRoot(parent);
    const directory = await fs.mkdtemp(
      path.join(root, 'sdui-pdf-')
    );

    const {findExpiredPdfDirectories} =
      require('../lib/attachment-retention');

    const expired = await findExpiredPdfDirectories(
      parent,
      Date.now()
    );

    assert.equal(expired.includes(directory), false);
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('ignores symbolic links and unrelated directories', async () => {
  const parent = await temporaryParent();

  try {
    const root = await preparePrivatePdfRoot(parent);

    const unrelated = await fs.mkdtemp(
      path.join(root, 'unrelated-')
    );

    const symlink = path.join(root, 'sdui-pdf-fake');
    await fs.symlink(unrelated, symlink);

    const {findExpiredPdfDirectories} =
      require('../lib/attachment-retention');

    const expired = await findExpiredPdfDirectories(
      parent,
      Date.now() + 60 * 60 * 1000
    );

    assert.deepEqual(expired, []);
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('ignores directories with misleading PDF prefixes', async () => {
  const parent = await temporaryParent();

  try {
    const root = await preparePrivatePdfRoot(parent);

    for (const name of [
      'sdui-pdf-backups',
      'sdui-pdf-important',
      'sdui-pdf-abcdef-extra'
    ]) {
      await fs.mkdir(path.join(root, name), {mode: 0o700});
    }

    const {findExpiredPdfDirectories} =
      require('../lib/attachment-retention');

    const expired = await findExpiredPdfDirectories(
      parent,
      Date.now() + 60 * 60 * 1000
    );

    assert.deepEqual(expired, []);
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('accepts a valid private PDF directory', async () => {
  const parent = await temporaryParent();

  try {
    const {storePrivatePdf} = require('../lib/attachment-storage');
    const {inspectPrivatePdfDirectory} =
      require('../lib/attachment-retention');

    const saved = await storePrivatePdf(
      Buffer.from('%PDF-1.4\nSynthetic'),
      parent
    );

    assert.equal(
      await inspectPrivatePdfDirectory(saved.directory),
      true
    );
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('rejects unsafe PDF file permissions', async () => {
  const parent = await temporaryParent();

  try {
    const {storePrivatePdf} = require('../lib/attachment-storage');
    const {inspectPrivatePdfDirectory} =
      require('../lib/attachment-retention');

    const saved = await storePrivatePdf(
      Buffer.from('%PDF-1.4\nSynthetic'),
      parent
    );

    await fs.chmod(saved.filePath, 0o644);

    assert.equal(
      await inspectPrivatePdfDirectory(saved.directory),
      false
    );
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('rejects private PDF directories with extra files', async () => {
  const parent = await temporaryParent();

  try {
    const {storePrivatePdf} = require('../lib/attachment-storage');
    const {inspectPrivatePdfDirectory} =
      require('../lib/attachment-retention');

    const saved = await storePrivatePdf(
      Buffer.from('%PDF-1.4\nSynthetic'),
      parent
    );

    await fs.writeFile(
      path.join(saved.directory, 'unexpected.txt'),
      'Synthetic'
    );

    assert.equal(
      await inspectPrivatePdfDirectory(saved.directory),
      false
    );
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('rejects symbolic links inside PDF directories', async () => {
  const parent = await temporaryParent();

  try {
    const {storePrivatePdf} = require('../lib/attachment-storage');
    const {inspectPrivatePdfDirectory} =
      require('../lib/attachment-retention');

    const saved = await storePrivatePdf(
      Buffer.from('%PDF-1.4\nSynthetic'),
      parent
    );

    await fs.unlink(saved.filePath);
    await fs.symlink(
      path.join(parent, 'missing-target'),
      saved.filePath
    );

    assert.equal(
      await inspectPrivatePdfDirectory(saved.directory),
      false
    );
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('creates a missing private instance directory', async () => {
  const parent = await temporaryParent();

  try {
    const instanceDir = path.join(parent, 'sdui.0');
    const root = await preparePrivatePdfRoot(instanceDir);

    const instanceStat = await fs.lstat(instanceDir);
    const rootStat = await fs.lstat(root);

    assert.equal(instanceStat.mode & 0o777, 0o700);
    assert.equal(rootStat.mode & 0o777, 0o700);
    assert.equal(root, path.join(instanceDir, 'private-pdfs'));
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});

test('rejects an instance directory with unsafe permissions', async () => {
  const parent = await temporaryParent();

  try {
    const instanceDir = path.join(parent, 'sdui.0');

    await fs.mkdir(instanceDir, {mode: 0o755});
    await fs.chmod(instanceDir, 0o755);

    await assert.rejects(
      preparePrivatePdfRoot(instanceDir),
      /Unsafe private instance directory/
    );
  } finally {
    await fs.rm(parent, {recursive: true, force: true});
  }
});
