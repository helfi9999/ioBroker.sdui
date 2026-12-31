'use strict';

const {isSecurePdfWebInstance} = require('./attachment-web-security');
const {mayDownloadPrivatePdf} = require('./attachment-web-auth');
const fs = require('node:fs/promises');
const path = require('node:path');
const {readIpcKey} = require('./attachment-ipc-key');
const {createSignedPdfRequest} = require('./attachment-ipc-auth');
const {readPrivatePdfForWeb} = require('./attachment-web-file');
const {removePrivatePdf} = require('./attachment-storage');

class SduiPdfWebExtension {
  constructor(server, webSettings, adapter, instanceSettings, app) {
    // The web adapter passes the complete instance object.
    const pdfSettings = instanceSettings?.native ?? instanceSettings;

    // Never register document routes on an insecure web instance.
    if (!isSecurePdfWebInstance(webSettings)) {
      return;
    }

    app.get('/sdui/pdf/:newsId/:attachmentId', async (req, res) => {
      res.set('Cache-Control', 'no-store');
      res.set('X-Content-Type-Options', 'nosniff');

      // Permissions come from trusted instance configuration,
      // never from query parameters or request body.
      const allowedUsers = Array.isArray(pdfSettings?.pdfAllowedUsers)
        ? pdfSettings.pdfAllowedUsers
        : [];

      if (
        !mayDownloadPrivatePdf(req, webSettings, allowedUsers) ||
        !['admin', 'system.user.admin'].includes(req.user)
      ) {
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

      // IPC connectivity is opt-in and does not deliver documents.
      const target = pdfSettings?.pdfTargetInstance;

      if (
        pdfSettings?.pdfIpcEnabled !== true ||
        !/^web\.[1-9][0-9]*$/.test(pdfSettings?.webInstance || '') ||
        pdfSettings?.pdfWebInstance !== pdfSettings.webInstance ||
        adapter?.namespace !== pdfSettings.webInstance ||
        instanceSettings?._id !== `system.adapter.${target}` ||
        typeof target !== 'string' ||
        !/^sdui\.[0-9]+$/.test(target) ||
        typeof adapter?.sendToAsync !== 'function'
      ) {
        res.status(503).send('PDF download not enabled');
        return;
      }

      try {
        // Load adapter-core only when the opt-in IPC path is reached.
        const utils = require('@iobroker/adapter-core');
        const instanceDir = utils.getAbsoluteInstanceDataDir(target);
        const root = path.join(instanceDir, 'private-pdfs');

        // Read-only checks: never create or modify the key directory.
        for (const directory of [instanceDir, root]) {
          const stat = await fs.lstat(directory);

          if (
            !stat.isDirectory() ||
            stat.isSymbolicLink() ||
            (stat.mode & 0o777) !== 0o700 ||
            (typeof process.getuid === 'function' &&
              stat.uid !== process.getuid())
          ) {
            throw new Error('Unsafe IPC directory');
          }
        }

        const key = await readIpcKey(root);
        const userId = req.user.startsWith('system.user.')
          ? req.user
          : `system.user.${req.user}`;

        const signedRequest = createSignedPdfRequest({
          userId,
          newsId: req.params.newsId,
          attachmentId: req.params.attachmentId
        }, key);

        const reply = await adapter.sendToAsync(
          target,
          'requestPrivatePdf',
          signedRequest
        );

        if (reply?.authorized !== true || reply?.available !== true) {
          throw new Error('Private PDF unavailable');
        }

        const {pdf, saved} = await readPrivatePdfForWeb(
          root,
          reply.directoryId,
          reply.fileId
        );

        // Remove the private temporary file before returning its bytes.
        await removePrivatePdf(saved);

        res.set('Content-Type', 'application/pdf');
        res.set('Content-Disposition', 'attachment; filename="sdui-attachment.pdf"');
        res.status(200).send(pdf);
        return;
      } catch {
        // Never expose credentials, paths or private document data.
      }

      res.status(503).send('PDF download not enabled');
    });
  }
}

module.exports = SduiPdfWebExtension;
