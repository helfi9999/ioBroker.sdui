'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');

const {
  isSecurePdfWebInstance
} = require('../lib/attachment-web-security');

test('rejects the current unauthenticated HTTP configuration', () => {
  assert.equal(
    isSecurePdfWebInstance({auth: false, secure: false}),
    false
  );
});

test('rejects HTTPS without authentication', () => {
  assert.equal(
    isSecurePdfWebInstance({auth: false, secure: true}),
    false
  );
});

test('rejects authentication without HTTPS', () => {
  assert.equal(
    isSecurePdfWebInstance({auth: true, secure: false}),
    false
  );
});

test('accepts authenticated HTTPS configuration', () => {
  assert.equal(
    isSecurePdfWebInstance({auth: true, secure: true}),
    true
  );
});

test('rejects missing or incomplete settings', () => {
  assert.equal(isSecurePdfWebInstance(null), false);
  assert.equal(isSecurePdfWebInstance({}), false);
  assert.equal(isSecurePdfWebInstance({auth: true}), false);
});
