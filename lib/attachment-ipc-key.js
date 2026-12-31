'use strict';

const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const KEY_FILE = 'pdf-ipc.key';

async function readIpcKey(root) {
  const file = path.join(root, KEY_FILE);

  const handle = await fs.open(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW
  );

  try {
    const stat = await handle.stat();

    if (
      !stat.isFile() ||
      (stat.mode & 0o777) !== 0o600 ||
      (typeof process.getuid === 'function' &&
        stat.uid !== process.getuid()) ||
      stat.size !== 32
    ) {
      throw new Error('Unsafe PDF IPC key file');
    }

    const key = await handle.readFile();

    if (key.length !== 32) {
      throw new Error('Invalid PDF IPC key');
    }

    return key;
  } finally {
    await handle.close();
  }
}

async function createIpcKey(root) {
  const file = path.join(root, KEY_FILE);
  const key = crypto.randomBytes(32);

  try {
    const handle = await fs.open(
      file,
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        constants.O_NOFOLLOW,
      0o600
    );

    try {
      await handle.writeFile(key);
    } finally {
      await handle.close();
    }

    return await readIpcKey(root);
  } catch (error) {
    if (error.code === 'EEXIST') {
      return readIpcKey(root);
    }

    throw error;
  }
}

module.exports = {readIpcKey, createIpcKey};
