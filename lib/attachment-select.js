'use strict';

const { validateDownloadUrl } = require('./attachment-download');
const { SDUI_ATTACHMENT_HOST } = require('./attachment-sdui');

function selectNewsPdfUrl(payload, newsId, attachmentId) {
  const validId = value => /^\d+$/.test(String(value ?? ''));

  if (!validId(newsId) || !validId(attachmentId)) {
    throw new Error('Invalid attachment selection');
  }

  if (payload?.status !== 'SUCCESS' || !Array.isArray(payload.data)) {
    throw new Error('Invalid news response');
  }

  const news = payload.data.find(
    item => validId(item?.id) && String(item.id) === String(newsId)
  );

  const file = Array.isArray(news?.attachments)
    ? news.attachments.find(
      item => validId(item?.id) &&
        String(item.id) === String(attachmentId)
    )
    : null;

  if (!file) {
    throw new Error('PDF attachment not found');
  }

  const extension = String(file.extension || '')
    .replace(/^\./, '')
    .toLowerCase();

  const fileType = String(file.file_type || '').toLowerCase();
  const type = String(file.type || '').toLowerCase();

  if (
    extension !== 'pdf' &&
    fileType !== 'application/pdf' &&
    type !== 'application/pdf'
  ) {
    throw new Error('Attachment is not a PDF');
  }

  const candidates = [
    file.meta?.download_uri,
    file.meta?.uri,
    file.meta?.temp_uri
  ];

  for (const candidate of candidates) {
    if (typeof candidate !== 'string') {
continue;
}

    try {
      validateDownloadUrl(candidate, SDUI_ATTACHMENT_HOST);
      return candidate;
    } catch {
      // Ignore invalid or unauthorized download references.
    }
  }

  throw new Error('No permitted PDF download URL');
}

module.exports = { selectNewsPdfUrl };
