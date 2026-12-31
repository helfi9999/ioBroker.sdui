'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {
  readIpcKey,
  createIpcKey
} = require('../lib/attachment-ipc-key');

async function withRoot(run) {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), 'sdui-ipc-key-test-')
  );

  try {
    await run(root);
  } finally {
    await fs.rm(root, {recursive: true, force: true});
  }
}

test('creates a private 256-bit key', async () => {
  await withRoot(async root => {
    const key = await createIpcKey(root);
    const stat = await fs.stat(path.join(root, 'pdf-ipc.key'));

    assert.equal(key.length, 32);
    assert.equal(stat.mode & 0o777, 0o600);
    assert.deepEqual(await readIpcKey(root), key);
  });
});

test('reuses an existing key', async () => {
  await withRoot(async root => {
    const first = await createIpcKey(root);
    const second = await createIpcKey(root);

    assert.deepEqual(second, first);
  });
});

test('rejects unsafe key permissions', async () => {
  await withRoot(async root => {
    await createIpcKey(root);
    await fs.chmod(path.join(root, 'pdf-ipc.key'), 0o644);

    await assert.rejects(
      readIpcKey(root),
      /Unsafe PDF IPC key file/
    );
  });
});

test('rejects symbolic links', async () => {
  await withRoot(async root => {
    const outside = path.join(root, 'outside.txt');
    await fs.writeFile(outside, 'Synthetic');

    await fs.symlink(
      outside,
      path.join(root, 'pdf-ipc.key')
    );

    await assert.rejects(readIpcKey(root));
  });
});

test('does not create a missing key when reading', async () => {
  await withRoot(async root => {
    await assert.rejects(readIpcKey(root));

    await assert.rejects(
      fs.stat(path.join(root, 'pdf-ipc.key')),
      {code: 'ENOENT'}
    );
  });
});
