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

      // Deny by default until explicit permissions are configured.
      const allowedUsers = [];

      if (!mayDownloadPrivatePdf(req, webSettings, allowedUsers)) {
        res.status(403).send('Forbidden');
        return;
      }

      // No PDF data or local paths may be exposed yet.
      res.status(503).send('PDF download not enabled');
    });
  }
}

module.exports = SduiPdfWebExtension;
