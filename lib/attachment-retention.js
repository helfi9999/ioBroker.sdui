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

  // Create the instance directory as private storage.
  try {
    await fs.mkdir(instanceDataDir, {mode: 0o700});
  } catch (error) {
    if (error.code !== 'EEXIST') {
      throw new Error('Cannot create private instance directory');
    }
  }

  const instanceStat = await fs.lstat(instanceDataDir);

  if (
    !instanceStat.isDirectory() ||
    instanceStat.isSymbolicLink() ||
    (instanceStat.mode & 0o777) !== 0o700 ||
    (typeof process.getuid === 'function' &&
      instanceStat.uid !== process.getuid())
  ) {
    throw new Error('Unsafe private instance directory');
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


const PDF_RETENTION_MS = 15 * 60 * 1000;

async function findExpiredPdfDirectories(instanceDataDir, now = Date.now()) {
  const root = await preparePrivatePdfRoot(instanceDataDir);
  const entries = await fs.readdir(root, {withFileTypes: true});
  const expired = [];

  for (const entry of entries) {
    if (
      !entry.isDirectory() ||
      entry.isSymbolicLink() ||
      !/^sdui-pdf-[A-Za-z0-9]{6}$/.test(entry.name)
    ) {
      continue;
    }

    const directory = path.join(root, entry.name);
    const stat = await fs.lstat(directory);

    if (
      !stat.isDirectory() ||
      stat.isSymbolicLink() ||
      (stat.mode & 0o777) !== 0o700 ||
      (typeof process.getuid === 'function' &&
        stat.uid !== process.getuid())
    ) {
      continue;
    }

    if (
      Number.isFinite(stat.birthtimeMs) &&
      now - stat.birthtimeMs >= PDF_RETENTION_MS
    ) {
      expired.push(directory);
    }
  }

  return expired;
}


async function inspectPrivatePdfDirectory(directory) {
  const stat = await fs.lstat(directory);

  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    (stat.mode & 0o777) !== 0o700 ||
    (typeof process.getuid === 'function' &&
      stat.uid !== process.getuid())
  ) {
    return false;
  }

  const entries = await fs.readdir(directory, {withFileTypes: true});

  if (entries.length !== 1) {
    return false;
  }

  const file = entries[0];

  if (
    !file.isFile() ||
    file.isSymbolicLink() ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.pdf$/i.test(file.name)
  ) {
    return false;
  }

  const fileStat = await fs.lstat(path.join(directory, file.name));

  return (
    fileStat.isFile() &&
    !fileStat.isSymbolicLink() &&
    (fileStat.mode & 0o777) === 0o600 &&
    (typeof process.getuid !== 'function' ||
      fileStat.uid === process.getuid())
  );
}

module.exports = {
  preparePrivatePdfRoot,
  findExpiredPdfDirectories,
  inspectPrivatePdfDirectory
};
