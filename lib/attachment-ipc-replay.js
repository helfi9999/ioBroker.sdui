'use strict';

const MAX_AGE_MS = 30_000;
const MAX_NONCES = 4096;

/**
 * Remove expired replay identifiers and enforce a bounded cache.
 *
 * @param {Map<string, number>} usedNonces Previously accepted nonces.
 * @param {number} [now] Current timestamp.
 * @returns {boolean} Whether capacity remains.
 */
function pruneUsedNonces(usedNonces, now = Date.now()) {
  if (!(usedNonces instanceof Map) || !Number.isSafeInteger(now)) {
    return false;
  }

  for (const [nonce, createdAt] of usedNonces) {
    if (
      !Number.isSafeInteger(createdAt) ||
      createdAt > now ||
      now - createdAt > MAX_AGE_MS
    ) {
      usedNonces.delete(nonce);
    }
  }

  return usedNonces.size < MAX_NONCES;
}

module.exports = {pruneUsedNonces};
