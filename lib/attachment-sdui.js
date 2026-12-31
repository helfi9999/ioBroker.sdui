'use strict';

const { requestPdfSecure } = require('./attachment-transport');

const SDUI_ATTACHMENT_HOST = 's3.de.io.cloud.ovh.net';

/**
 * Downloads a PDF from the configured SDUI attachment host.
 *
 * The URL must originate from a fresh, authenticated SDUI
 * API response. Never accept arbitrary user-supplied URLs.
 *
 * @param {string} url Authenticated SDUI attachment URL.
 * @param {typeof import("node:https").request} [requestImpl] Optional transport for tests.
 * @returns {Promise<Buffer>} Validated PDF content.
 */
function downloadSduiPdf(url, requestImpl) {
  return requestPdfSecure(
    url,
    SDUI_ATTACHMENT_HOST,
    requestImpl
  );
}

module.exports = {
  SDUI_ATTACHMENT_HOST,
  downloadSduiPdf
};
