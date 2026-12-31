'use strict';

function validateDownloadUrl(value, allowedHostname) {
  if (typeof value !== 'string' || value.length > 8192) {
    throw new Error('Invalid download URL');
  }

  if (typeof allowedHostname !== 'string' ||
      !/^[a-z0-9.-]+$/.test(allowedHostname) ||
      !allowedHostname.includes('.')) {
    throw new Error('Invalid allowed hostname');
  }

  let url;

  try {
    url = new URL(value);
  } catch {
    throw new Error('Invalid download URL');
  }

  if (url.protocol !== 'https:' ||
      url.hostname !== allowedHostname ||
      url.username ||
      url.password ||
      url.port ||
      url.hash) {
    throw new Error('Download URL not permitted');
  }

  return url;
}

module.exports = { validateDownloadUrl };
