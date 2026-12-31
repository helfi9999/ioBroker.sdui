'use strict';

const https = require('node:https');
const { createSafeLookup } = require('./attachment-dns');
const { validateDownloadUrl } = require('./attachment-download');

const MAX_SIZE = 10 * 1024 * 1024;

function requestPdfSecure(value, allowedHostname, requestImpl = https.request) {
  let url;

  try {
    url = validateDownloadUrl(value, allowedHostname);
  } catch {
    return Promise.reject(new Error('Download URL not permitted'));
  }

  return new Promise((resolve, reject) => {
    let settled = false;

    function fail() {
      if (settled) {
return;
}
      settled = true;
      reject(new Error('Secure PDF request failed'));
    }

    const req = requestImpl({
      protocol: 'https:',
      hostname: url.hostname,
      port: 443,
      path: url.pathname + url.search,
      method: 'GET',
      headers: { Accept: 'application/pdf' },
      lookup: createSafeLookup(url.hostname),
      family: 4,
      agent: false,
      servername: url.hostname,
      rejectUnauthorized: true
    }, res => {
      if (res.statusCode !== 200) {
        res.destroy();
        fail();
        return;
      }

      const type = String(res.headers['content-type'] || '');
      if (!/^application\/pdf(?:\s*;|$)/i.test(type)) {
        res.destroy();
        fail();
        return;
      }

      const lengthHeader = res.headers['content-length'];
      if (lengthHeader !== undefined) {
        const length = Number(lengthHeader);

        if (!Number.isSafeInteger(length) ||
            length < 0 || length > MAX_SIZE) {
          res.destroy();
          fail();
          return;
        }
      }

      const chunks = [];
      let total = 0;

      res.on('data', chunk => {
        total += chunk.length;

        if (total > MAX_SIZE) {
          req.destroy();
          fail();
          return;
        }

        chunks.push(chunk);
      });

      res.on('end', () => {
        if (settled) {
return;
}

        const pdf = Buffer.concat(chunks, total);

        if (pdf.length < 5 ||
            pdf.subarray(0, 5).toString('ascii') !== '%PDF-') {
          fail();
          return;
        }

        settled = true;
        resolve(pdf);
      });

      res.on('error', fail);
      res.on('close', () => {
        if (!res.complete) {
fail();
}
      });
    });

    req.setTimeout(20000, () => {
      req.destroy();
      fail();
    });

    req.on('error', fail);
    req.end();
  });
}

module.exports = { requestPdfSecure };
