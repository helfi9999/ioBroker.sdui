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
