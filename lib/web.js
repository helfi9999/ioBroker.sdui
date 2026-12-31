'use strict';

const {isSecurePdfWebInstance} = require('./attachment-web-security');
const {mayDownloadPrivatePdf} = require('./attachment-web-auth');

class SduiPdfWebExtension {
  constructor(server, webSettings, adapter, instanceSettings, app) {
    // Never register document routes on an insecure web instance.
    if (!isSecurePdfWebInstance(webSettings)) {
      return;
    }

    app.get('/sdui/pdf/:newsId/:attachmentId', (req, res) => {
      res.set('Cache-Control', 'no-store');
      res.set('X-Content-Type-Options', 'nosniff');

      // Permissions come from trusted instance configuration,
      // never from query parameters or request body.
      const allowedUsers = Array.isArray(instanceSettings?.pdfAllowedUsers)
        ? instanceSettings.pdfAllowedUsers
        : [];

      if (!mayDownloadPrivatePdf(req, webSettings, allowedUsers)) {
        res.status(403).send('Forbidden');
        return;
      }

      const validId = value =>
        typeof value === 'string' &&
        /^[0-9]+$/.test(value) &&
        value.length <= 18;

      if (
        !validId(req.params?.newsId) ||
        !validId(req.params?.attachmentId)
      ) {
        res.status(400).send('Invalid attachment request');
        return;
      }

      // Remain fail-closed until authenticated IPC is implemented.
      res.status(503).send('PDF download not enabled');
    });
  }
}

module.exports = SduiPdfWebExtension;
