'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const {
  preparePrivatePdfRoot,
  inspectPrivatePdfDirectory
} = require('./attachment-retention');

const DIRECTORY_PATTERN = /^sdui-pdf-[A-Za-z0-9]{6}$/;
const PDF_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.pdf$/i;

async function removeExpiredPdfDirectory(instanceDataDir, directory, now = Date.now()) {
  const root = await preparePrivatePdfRoot(instanceDataDir);

  if (
    typeof directory !== 'string' ||
    path.dirname(directory) !== root ||
    !DIRECTORY_PATTERN.test(path.basename(directory))
  ) {
    throw new Error('Invalid PDF cleanup target');
  }

  const stat = await fs.lstat(directory);

  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    !Number.isFinite(stat.birthtimeMs) ||
    now - stat.birthtimeMs < 15 * 60 * 1000
  ) {
    throw new Error('PDF directory not eligible for cleanup');
  }

  if (!(await inspectPrivatePdfDirectory(directory))) {
    throw new Error('Unsafe PDF directory contents');
  }

  const entries = await fs.readdir(directory);

  if (
    entries.length !== 1 ||
    !PDF_PATTERN.test(entries[0])
  ) {
    throw new Error('Unsafe PDF directory contents');
  }

  const filePath = path.join(directory, entries[0]);

  // Reject changed file types immediately before cleanup.
  const fileStat = await fs.lstat(filePath);
  if (
    !fileStat.isFile() ||
    fileStat.isSymbolicLink() ||
    (fileStat.mode & 0o777) !== 0o600 ||
    (typeof process.getuid === 'function' &&
      fileStat.uid !== process.getuid())
  ) {
    throw new Error('Unsafe PDF cleanup file');
  }

  await fs.unlink(filePath);
  await fs.rmdir(directory);

  return true;
}

module.exports = {removeExpiredPdfDirectory};
