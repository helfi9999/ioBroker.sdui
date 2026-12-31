'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');

const {mayDownloadPrivatePdf} = require('../lib/attachment-web-auth');

const secureWeb = {auth: true, secure: true};

const request = {
  user: 'system.user.testuser',
  isAuthenticated: () => true
};

test('rejects requests without an explicit user permission', () => {
  assert.equal(mayDownloadPrivatePdf(request, secureWeb, []), false);
});

test('accepts an explicitly permitted authenticated user', () => {
  assert.equal(
    mayDownloadPrivatePdf(request, secureWeb, ['system.user.testuser']),
    true
  );
});

test('rejects users not on the permission list', () => {
  assert.equal(
    mayDownloadPrivatePdf(request, secureWeb, ['system.user.other']),
    false
  );
});

test('rejects unauthenticated requests', () => {
  assert.equal(
    mayDownloadPrivatePdf(
      {...request, isAuthenticated: () => false},
      secureWeb,
      ['system.user.testuser']
    ),
    false
  );
});

test('rejects insecure web configuration', () => {
  assert.equal(
    mayDownloadPrivatePdf(
      request,
      {auth: false, secure: false},
      ['system.user.testuser']
    ),
    false
  );
});

test('rejects missing or unexpected user identity', () => {
  assert.equal(
    mayDownloadPrivatePdf(
      {...request, user: undefined},
      secureWeb,
      ['system.user.testuser']
    ),
    false
  );
});
