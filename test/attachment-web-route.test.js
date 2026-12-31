'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');

const SduiPdfWebExtension = require('../lib/web');

function createApp() {
  const routes = [];

  return {
    routes,
    get(path, handler) {
      routes.push({path, handler});
    }
  };
}

test('does not register PDF routes on insecure web instances', () => {
  const app = createApp();

  new SduiPdfWebExtension(
    null,
    {auth: false, secure: false},
    null,
    {},
    app
  );

  assert.equal(app.routes.length, 0);
});

test('registers PDF route for authenticated HTTPS', () => {
  const app = createApp();

  new SduiPdfWebExtension(
    null,
    {auth: true, secure: true},
    null,
    {},
    app
  );

  assert.equal(app.routes.length, 1);
  assert.equal(
    app.routes[0].path,
    '/sdui/pdf/:newsId/:attachmentId'
  );
});

test('denies PDF access without explicit user permission', () => {
  const app = createApp();

  new SduiPdfWebExtension(
    null,
    {auth: true, secure: true},
    null,
    {},
    app
  );

  let statusCode;
  let responseBody;

  const response = {
    set() {
      return this;
    },
    status(code) {
      statusCode = code;
      return this;
    },
    send(body) {
      responseBody = body;
    }
  };

  app.routes[0].handler(
    {
      user: 'admin',
      isAuthenticated: () => true
    },
    response
  );

  assert.equal(statusCode, 403);
  assert.equal(responseBody, 'Forbidden');
});
