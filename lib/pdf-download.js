'use strict';

const { normalizeNews } = require('./news');

const API = 'https://api.sdui.app';
// The exact OVH object storage origin was observed in an authenticated SDUI
// news attachment reference during live testing. It is shared storage, so
// never send the SDUI bearer token to it or allow arbitrary OVH subdomains.
const FILE_STORAGE = 'https://s3.de.io.cloud.ovh.net';
const TRUSTED_ORIGINS = new Set([API, 'https://sdui.app', FILE_STORAGE]);
const MAX_PDF_BYTES = 64 * 1024 * 1024;

class DownloadError extends Error {
  constructor(code, diagnostic) {
    super(code);
    this.code = code;
    if (diagnostic) this.diagnostic = diagnostic;
  }
}

function requirePdfDownloadsEnabled(config) {
  if (config?.downloadNewsPdfs !== true) throw new DownloadError('download_disabled');
}

function parseCommand(value) {
  if (typeof value !== 'string' || value.length > 200) throw new DownloadError('invalid_command');
  let command;
  try { command = JSON.parse(value); } catch { throw new DownloadError('invalid_command'); }
  const newsId = String(command?.newsId ?? '');
  const attachmentId = String(command?.attachmentId ?? '');
  if (!/^\d{1,32}$/.test(newsId) || !/^\d{1,32}$/.test(attachmentId)) {
    throw new DownloadError('invalid_command');
  }
  return { newsId, attachmentId };
}

function getReferences(entries, { newsId, attachmentId }) {
  // Select only a PDF belonging to a news item from the current authenticated feed.
  const normalized = normalizeNews(entries).find(item => item.id === newsId);
  if (!normalized?.attachments.some(file => file.id === attachmentId && file.is_pdf)) {
    throw new DownloadError('pdf_not_found');
  }
  const raw = entries.find(item => String(item?.id) === newsId);
  const file = raw.attachments.find(item => String(item?.id) === attachmentId);
  const refs = [file.meta?.download_uri, file.meta?.uri, file.meta?.temp_uri]
    .filter(value => typeof value === 'string' && value.trim());
  if (!refs.length) throw new DownloadError('no_download_reference');
  return [...new Set(refs)];
}

function validateUrl(value, base = API, stage = 'reference') {
  let url;
  try { url = new URL(value, base); } catch { throw new DownloadError('invalid_reference'); }
  let reason;
  if (url.username || url.password) reason = 'embedded_credentials';
  else if (url.protocol !== 'https:') reason = 'non_https';
  else if (!TRUSTED_ORIGINS.has(url.origin)) reason = 'origin_not_allowlisted';
  else if (url.origin === API && !url.pathname.startsWith('/v1/')) reason = 'api_path_not_allowlisted';
  if (reason) {
    // Admin-only diagnostic; never copy paths, query strings, userinfo or fragments.
    const diagnostic = { stage, reason };
    if (url.protocol === 'https:' && !url.username && !url.password) diagnostic.origin = url.origin;
    throw new DownloadError('unverified_download_origin', diagnostic);
  }
  return url;
}

async function downloadPdf(reference, token, { fetchImpl = fetch, maxBytes = MAX_PDF_BYTES,
  timeoutMs = 90000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let url = validateUrl(reference);
    for (let redirects = 0; redirects <= 3; redirects++) {
      const headers = { Accept: 'application/pdf, application/octet-stream' };
      if (url.origin === API) headers.Authorization = 'Bearer ' + token;
      const response = await fetchImpl(url.toString(), {
        method: 'GET', headers, redirect: 'manual', signal: controller.signal
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        await response.body?.cancel();
        if (!location || redirects === 3) throw new DownloadError('redirect_limit');
        const next = validateUrl(location, url, 'redirect');
        // A shared storage server must not redirect an authenticated request
        // back to the API or another origin.
        if (url.origin === FILE_STORAGE && next.origin !== FILE_STORAGE) {
          throw new DownloadError('unverified_download_origin', {
            stage: 'redirect', reason: 'storage_cross_origin_redirect', origin: next.origin
          });
        }
        url = next;
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new DownloadError(response.status === 401 && url.origin === API
          ? 'unauthorized' : 'http_error', { origin: url.origin, httpStatus: response.status });
      }
      const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const length = response.headers.get('content-length');
      if (!['application/pdf', 'application/octet-stream', 'binary/octet-stream'].includes(type)) {
        await response.body?.cancel();
        throw new DownloadError('not_pdf');
      }
      if (length !== null && Number(length) > maxBytes) {
        await response.body?.cancel();
        throw new DownloadError('too_large');
      }
      if (!response.body) throw new DownloadError('not_pdf');
      const reader = response.body.getReader();
      const chunks = [];
      let bytes = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > maxBytes) {
            await reader.cancel();
            throw new DownloadError('too_large');
          }
          chunks.push(Buffer.from(value));
        }
      } finally {
        reader.releaseLock();
      }
      const pdf = Buffer.concat(chunks, bytes);
      if (pdf.subarray(0, 5).toString('ascii') !== '%PDF-') {
        throw new DownloadError('not_pdf');
      }
      return pdf;
    }
  } catch (error) {
    if (error instanceof DownloadError) throw error;
    // Do not surface potentially sensitive URLs, tokens or response bodies.
    throw new DownloadError(controller.signal.aborted ? 'timeout' : 'download_failed');
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  throw new DownloadError('redirect_limit');
}


module.exports = { DownloadError, requirePdfDownloadsEnabled, parseCommand, getReferences, downloadPdf, MAX_PDF_BYTES };
