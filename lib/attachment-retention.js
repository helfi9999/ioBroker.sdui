'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

async function preparePrivatePdfRoot(instanceDataDir) {
  if (
    typeof instanceDataDir !== 'string' ||
    !path.isAbsolute(instanceDataDir)
  ) {
    throw new Error('Invalid instance data directory');
  }

  const root = path.join(instanceDataDir, 'private-pdfs');

  try {
    await fs.mkdir(root, {mode: 0o700});
  } catch (error) {
    if (error.code !== 'EEXIST') {
      throw new Error('Cannot create private PDF directory');
    }
  }

  const stat = await fs.lstat(root);

  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    (stat.mode & 0o777) !== 0o700 ||
    (typeof process.getuid === 'function' &&
      stat.uid !== process.getuid())
  ) {
    throw new Error('Unsafe private PDF directory');
  }

  return root;
}

module.exports = {preparePrivatePdfRoot};
