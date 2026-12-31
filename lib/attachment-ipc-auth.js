'use strict';

const crypto = require('node:crypto');

const MAX_AGE_MS = 30_000;
const ID_PATTERN = /^[0-9]{1,18}$/;
const USER_PATTERN = /^system\.user\.[A-Za-z0-9_-]+$/;
const NONCE_PATTERN = /^[0-9a-f]{32}$/;
const SIGNATURE_PATTERN = /^[0-9a-f]{64}$/;

function validFields(value) {
  return (
    value &&
    typeof value === 'object' &&
    USER_PATTERN.test(value.userId || '') &&
    ID_PATTERN.test(value.newsId || '') &&
    ID_PATTERN.test(value.attachmentId || '') &&
    Number.isSafeInteger(value.createdAt) &&
    NONCE_PATTERN.test(value.nonce || '')
  );
}

function validKey(key) {
  return Buffer.isBuffer(key) && key.length >= 32;
}

function signatureFor(request, key) {
  const payload = JSON.stringify([
    request.userId,
    request.newsId,
    request.attachmentId,
    request.createdAt,
    request.nonce
  ]);

  return crypto.createHmac('sha256', key)
    .update(payload)
    .digest('hex');
}

function createSignedPdfRequest(fields, key, now = Date.now()) {
  if (
    !validKey(key) ||
    !fields ||
    !Number.isSafeInteger(now)
  ) {
    throw new Error('Invalid PDF signing input');
  }

  const request = {
    userId: fields.userId,
    newsId: fields.newsId,
    attachmentId: fields.attachmentId,
    createdAt: now,
    nonce: crypto.randomBytes(16).toString('hex')
  };

  if (!validFields(request)) {
    throw new Error('Invalid PDF request fields');
  }

  return {
    ...request,
    signature: signatureFor(request, key)
  };
}

function verifySignedPdfRequest(request, key, usedNonces, now = Date.now()) {
  if (
    !validKey(key) ||
    !validFields(request) ||
    !SIGNATURE_PATTERN.test(request.signature || '') ||
    !(usedNonces instanceof Map) ||
    !Number.isSafeInteger(now) ||
    request.createdAt > now ||
    now - request.createdAt > MAX_AGE_MS ||
    usedNonces.has(request.nonce)
  ) {
    return false;
  }

  const actual = Buffer.from(request.signature, 'hex');
  const expected = Buffer.from(signatureFor(request, key), 'hex');

  if (!crypto.timingSafeEqual(actual, expected)) {
    return false;
  }

  usedNonces.set(request.nonce, request.createdAt);
  return true;
}

module.exports = {
  createSignedPdfRequest,
  verifySignedPdfRequest
};
