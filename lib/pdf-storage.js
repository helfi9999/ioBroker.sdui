'use strict';

const { DownloadError, MAX_PDF_BYTES } = require('./pdf-download');

const PDF_RETENTION_MS = 15 * 60 * 1000;
const CLEANUP_RETRY_MS = 60 * 1000;
const PRIVATE_ACL = {
  owner: 'system.user.admin', ownerGroup: 'system.group.administrator', object: 0x600
};
const FILE_NAME = 'current.pdf';

function isPrivateAcl(acl, kind) {
  return acl?.owner === PRIVATE_ACL.owner &&
    acl.ownerGroup === PRIVATE_ACL.ownerGroup &&
    (kind === 'file' ? acl.permissions === 0x600 :
      acl.object === 0x600 && (kind !== 'state' || acl.state === 0x600));
}

async function ensurePrivatePdfObjects(adapter) {
  const objects = [
    ['attachments', {
      type: 'meta', common: {name: 'Private SDUI PDF attachments', type: 'meta.folder'},
      native: {}, acl: {...PRIVATE_ACL}
    }],
    ...[
      ['news.downloadPdf', 'Download PDF by news and attachment ID (JSON)', true],
      ['news.downloadStatus', 'PDF download result (JSON)', false]
    ].map(([id, name, write]) => [id, {
      type: 'state', common: {name, type: 'string', role: 'json', read: true, write},
      native: {}, acl: {...PRIVATE_ACL, state: 0x600}
    }])
  ];
  for (const [id, definition] of objects) {
    // Update existing ACLs as well as create new objects; do not rely on defaults.
    await adapter.extendObjectAsync(id, definition);
    const actual = await adapter.getObjectAsync(id);
    if (actual?.type !== definition.type || !isPrivateAcl(actual.acl, definition.type)) {
      throw new DownloadError('private_acl_failed');
    }
  }
}

async function removePdfScratch(adapter) {
  const store = `${adapter.namespace}.attachments`;
  if (!await adapter.fileExistsAsync(store, FILE_NAME)) return;
  try {
    await adapter.unlinkAsync(store, FILE_NAME);
  } catch (error) {
    // The consumer may have removed it concurrently.
    if (await adapter.fileExistsAsync(store, FILE_NAME)) throw error;
  }
}

async function savePdfScratch(adapter, pdf) {
  if (!Buffer.isBuffer(pdf) || pdf.length > MAX_PDF_BYTES) throw new DownloadError('too_large');
  const store = `${adapter.namespace}.attachments`;
  // Recreate rather than overwrite so an old file's ACL cannot survive.
  await removePdfScratch(adapter);
  try {
    await adapter.writeFileAsync(store, FILE_NAME, pdf, {
      mode: 0x600, user: PRIVATE_ACL.owner, group: PRIVATE_ACL.ownerGroup,
      mimeType: 'application/pdf'
    });
    const files = await adapter.readDirAsync(store, '');
    const file = files.find(item => item.file === FILE_NAME && !item.isDir);
    // Verify the persisted file ACL, not merely the requested mode.
    if (!isPrivateAcl(file?.acl, 'file')) throw new DownloadError('private_acl_failed');
    return `${store}/${FILE_NAME}`;
  } catch (error) {
    // Do not publish a path to a file whose privacy could not be verified.
    await removePdfScratch(adapter);
    throw error;
  }
}

class PdfScratch {
  constructor(adapter, {now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout} = {}) {
    this.adapter = adapter;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.timer = null;
    this.generation = 0;
    this.closed = false;
    this.queue = Promise.resolve();
  }

  run(operation) {
    // Serialize writes and expiry/stop cleanup. An old timer must never
    // delete a replacement PDF, even if it fires while that write is underway.
    const result = this.queue.then(operation);
    this.queue = result.catch(() => {});
    return result;
  }

  async initialize() {
    try {
      await ensurePrivatePdfObjects(this.adapter);
    } finally {
      // Remove any file left by a previous version, restart or interrupted run.
      try {
        await removePdfScratch(this.adapter);
      } catch (error) {
        if (!this.closed) this.schedule(this.generation, null, {}, CLEANUP_RETRY_MS);
        throw error;
      }
    }
  }

  cancelTimer() {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
  }

  schedule(generation, expiresAt, command, delay) {
    const timer = this.setTimer(() => {
      if (this.timer === timer) this.timer = null;
      return this.run(async () => {
        if (this.closed || generation !== this.generation) return;
        try {
          await removePdfScratch(this.adapter);
          if (expiresAt !== null) {
            let status;
            try {
              status = JSON.parse((await this.adapter.getStateAsync('news.downloadStatus'))?.val || '{}');
            } catch { status = {}; }
            if (status.status === 'ready' && status.expiresAt === expiresAt &&
                status.newsId === command.newsId && status.attachmentId === command.attachmentId) {
              await this.adapter.setStateAsync('news.downloadStatus', {
                val: JSON.stringify({...command, status: 'expired', expiresAt}), ack: true
              });
            }
          }
        } catch {
          this.adapter.log.warn('SDUI PDF scratch cleanup failed; retrying');
          if (!this.closed && generation === this.generation) {
            this.schedule(generation, expiresAt, command, CLEANUP_RETRY_MS);
          }
        }
      });
    }, delay);
    this.timer = timer;
    timer?.unref?.();
  }

  save(pdf, command) {
    return this.run(async () => {
      if (this.closed) throw new DownloadError('download_stopped');
      this.cancelTimer();
      const generation = ++this.generation;
      try {
        const path = await savePdfScratch(this.adapter, pdf);
        if (this.closed) {
          await removePdfScratch(this.adapter);
          throw new DownloadError('download_stopped');
        }
        const expiresAt = new Date(this.now() + PDF_RETENTION_MS).toISOString();
        this.schedule(generation, expiresAt, command, PDF_RETENTION_MS);
        return {path, expiresAt};
      } catch (error) {
        // If a write/verification/cleanup failed, retry removal even if
        // there is no ready status. Never retain a failed partial file.
        if (!this.closed) this.schedule(generation, null, command, CLEANUP_RETRY_MS);
        throw error;
      }
    });
  }

  stop() {
    this.closed = true;
    ++this.generation;
    this.cancelTimer();
    return this.run(() => removePdfScratch(this.adapter));
  }
}

module.exports = {
  PDF_RETENTION_MS, CLEANUP_RETRY_MS, ensurePrivatePdfObjects,
  removePdfScratch, savePdfScratch, PdfScratch
};
