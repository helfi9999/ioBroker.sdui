'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {constants} = require('node:fs');

const MAX_PDF_SIZE = 10 * 1024 * 1024;

async function readPrivatePdfForWeb(root, directoryId, fileId) {
  if (
    typeof directoryId !== 'string' ||
    !/^sdui-pdf-[A-Za-z0-9]{6}$/.test(directoryId) ||
    typeof fileId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/.test(fileId)
  ) {
    throw new Error('Invalid private PDF identifier');
  }

  const directory = path.join(root, directoryId);
  const filePath = path.join(directory, fileId);

  const dirStat = await fs.lstat(directory);

  if (
    !dirStat.isDirectory() ||
    dirStat.isSymbolicLink() ||
    (dirStat.mode & 0o777) !== 0o700 ||
    (typeof process.getuid === 'function' &&
      dirStat.uid !== process.getuid())
  ) {
    throw new Error('Unsafe private PDF directory');
  }

  const handle = await fs.open(
    filePath,
    constants.O_RDONLY | constants.O_NOFOLLOW
  );

  try {
    const stat = await handle.stat();

    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      (stat.mode & 0o777) !== 0o600 ||
      stat.size < 5 ||
      stat.size > MAX_PDF_SIZE ||
      (typeof process.getuid === 'function' &&
        stat.uid !== process.getuid())
    ) {
      throw new Error('Unsafe private PDF file');
    }

    const pdf = await handle.readFile();

    if (
      pdf.length !== stat.size ||
      pdf.subarray(0, 5).toString('ascii') !== '%PDF-'
    ) {
      throw new Error('Invalid private PDF content');
    }

    return {
      pdf,
      saved: {directory, filePath}
    };
  } finally {
    await handle.close();
  }
}

module.exports = {readPrivatePdfForWeb};
