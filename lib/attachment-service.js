'use strict';

const { selectNewsPdfUrl } = require('./attachment-select');
const { downloadSduiPdf } = require('./attachment-sdui');

/**
 * Download a selected PDF from an authenticated news response.
 * Never persist or log the signed download URL.
 *
 * @param {object} payload Fresh authenticated SDUI news response.
 * @param {string} newsId News identifier.
 * @param {string} attachmentId Attachment identifier.
 * @param {typeof import("node:https").request} [requestImpl] Test transport.
 * @returns {Promise<Buffer>} Validated PDF data.
 */
async function downloadNewsPdf(payload, newsId, attachmentId, requestImpl) {
  const url = selectNewsPdfUrl(payload, newsId, attachmentId);
  return downloadSduiPdf(url, requestImpl);
}

module.exports = { downloadNewsPdf };
