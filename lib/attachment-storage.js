'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_PDF_SIZE = 10 * 1024 * 1024;

/**
 * Store one validated PDF inside a private temporary directory.
 *
 * The parent directory must be selected by trusted adapter code.
 * Never use user-supplied paths or attachment filenames.
 *
 * @param {Buffer} pdf Validated PDF content.
 * @param {string} parentDir Trusted existing parent directory.
 * @returns {Promise<{directory: string, filePath: string}>} Private file location.
 */
async function storePrivatePdf(pdf, parentDir) {
  if (
    !Buffer.isBuffer(pdf) ||
    pdf.length < 5 ||
    pdf.length > MAX_PDF_SIZE ||
    pdf.subarray(0, 5).toString('ascii') !== '%PDF-'
  ) {
    throw new Error('Invalid PDF data');
  }

  const directory = await fs.mkdtemp(
    path.join(parentDir, 'sdui-pdf-')
  );

  let filePath;

  try {
    await fs.chmod(directory, 0o700);

    filePath = path.join(
      directory,
      `${crypto.randomUUID()}.pdf`
    );

    await fs.writeFile(filePath, pdf, {
      mode: 0o600,
      flag: 'wx'
    });

    await fs.chmod(filePath, 0o600);

    return {directory, filePath};
  } catch {
    // Remove only the file created by this operation.
    // Never recursively delete a directory.
    if (typeof filePath === 'string') {
      await fs.unlink(filePath).catch(() => {});
    }

    await fs.rmdir(directory).catch(() => {});
    throw new Error('Private PDF storage failed');
  }
}

/**
 * Remove only the specific PDF returned by storePrivatePdf.
 *
 * @param {{directory: string, filePath: string}} saved Stored PDF reference.
 * @returns {Promise<void>}
 */
async function removePrivatePdf(saved) {
  if (
    !saved ||
    typeof saved.directory !== 'string' ||
    typeof saved.filePath !== 'string' ||
    !path.basename(saved.directory).startsWith('sdui-pdf-') ||
    !/^[0-9a-f-]{36}\.pdf$/i.test(path.basename(saved.filePath)) ||
    path.dirname(saved.filePath) !== saved.directory
  ) {
    throw new Error('Invalid private PDF reference');
  }

  await fs.unlink(saved.filePath);
  await fs.rmdir(saved.directory);
}

module.exports = {storePrivatePdf, removePrivatePdf};
