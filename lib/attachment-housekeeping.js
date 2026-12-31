'use strict';

const {
  findExpiredPdfDirectories
} = require('./attachment-retention');

const {
  removeExpiredPdfDirectory
} = require('./attachment-cleanup');

/**
 * Clean expired private PDF files.
 *
 * @param {string} instanceDataDir Trusted instance data directory.
 * @param {number} [now] Current timestamp.
 * @returns {Promise<{removed: number, failed: number}>} Number of successful and failed cleanups.
 */
async function cleanupExpiredPdfs(instanceDataDir, now = Date.now()) {
  const directories = await findExpiredPdfDirectories(instanceDataDir, now);

  let removed = 0;
  let failed = 0;

  for (const directory of directories) {
    try {
      await removeExpiredPdfDirectory(instanceDataDir, directory, now);
      removed++;
    } catch {
      // Do not log paths, filenames or document contents.
      failed++;
    }
  }

  return {removed, failed};
}

module.exports = {cleanupExpiredPdfs};
