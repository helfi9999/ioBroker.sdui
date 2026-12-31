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

function invokePdfRoute(params, user = 'admin', allowedUsers = ['system.user.admin']) {
  const app = createApp();

  new SduiPdfWebExtension(
    null,
    {auth: true, secure: true},
    null,
    {pdfAllowedUsers: allowedUsers},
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
      user,
      isAuthenticated: () => true,
      params
    },
    response
  );

  return {statusCode, responseBody};
}

test('rejects invalid attachment IDs for permitted users', () => {
  const result = invokePdfRoute({
    newsId: '../private',
    attachmentId: '123'
  });

  assert.equal(result.statusCode, 400);
  assert.equal(result.responseBody, 'Invalid attachment request');
});

test('keeps PDF downloads disabled for permitted users', () => {
  const result = invokePdfRoute({
    newsId: '123',
    attachmentId: '456'
  });

  assert.equal(result.statusCode, 503);
  assert.equal(result.responseBody, 'PDF download not enabled');
});

test('denies non-admin users even when explicitly allowed', () => {
  const result = invokePdfRoute(
    {newsId: '123', attachmentId: '456'},
    'testuser',
    ['system.user.admin', 'system.user.testuser']
  );

  assert.equal(result.statusCode, 403);
  assert.equal(result.responseBody, 'Forbidden');
});

test('uses PDF permissions from the ioBroker native configuration', async () => {
  const app = createApp();

  new SduiPdfWebExtension(
    null,
    {auth: true, secure: true},
    null,
    {
      native: {
        pdfAllowedUsers: ['system.user.admin'],
        pdfIpcEnabled: false
      }
    },
    app
  );

  let statusCode;

  await app.routes[0].handler(
    {
      user: 'admin',
      isAuthenticated: () => true,
      params: {newsId: '123', attachmentId: '456'}
    },
    {
      set() {
 return this;
},
      status(code) {
        statusCode = code;
        return this;
      },
      send() {
 return this;
}
    }
  );

  assert.equal(statusCode, 503);
});

test('rejects unsafe or inconsistent PDF web-instance assignments', async () => {
  const cases = [
    {webInstance: '*', pdfWebInstance: 'web.1'},
    {webInstance: 'web.0', pdfWebInstance: 'web.0'},
    {webInstance: 'web.1', pdfWebInstance: 'web.2'}
  ];

  for (const settings of cases) {
    const app = createApp();
    let statusCode;

    new SduiPdfWebExtension(
      null,
      {auth: true, secure: true},
      {
        async sendToAsync() {
          assert.fail('Unsafe assignment reached IPC');
        }
      },
      {
        native: {
          ...settings,
          pdfAllowedUsers: ['system.user.admin'],
          pdfIpcEnabled: true,
          pdfTargetInstance: 'sdui.0'
        }
      },
      app
    );

    assert.equal(app.routes.length, 1);

    await app.routes[0].handler(
      {
        user: 'admin',
        isAuthenticated: () => true,
        params: {newsId: '123', attachmentId: '456'}
      },
      {
        set() {
          return this;
        },
        status(code) {
          statusCode = code;
          return this;
        },
        send() {
          return this;
        }
      }
    );

    assert.equal(statusCode, 503);
  }
});

test('rejects mismatched real web and SDUI instance identities', async () => {
  const cases = [
    {
      namespace: 'web.2',
      instanceId: 'system.adapter.sdui.0'
    },
    {
      namespace: 'web.1',
      instanceId: 'system.adapter.sdui.1'
    },
    {
      namespace: undefined,
      instanceId: 'system.adapter.sdui.0'
    },
    {
      namespace: 'web.1',
      instanceId: undefined
    }
  ];

  for (const item of cases) {
    const app = createApp();
    let statusCode;

    new SduiPdfWebExtension(
      null,
      {auth: true, secure: true},
      {
        namespace: item.namespace,
        async sendToAsync() {
          assert.fail('Mismatched identity reached IPC');
        }
      },
      {
        _id: item.instanceId,
        native: {
          webInstance: 'web.1',
          pdfWebInstance: 'web.1',
          pdfAllowedUsers: ['system.user.admin'],
          pdfIpcEnabled: true,
          pdfTargetInstance: 'sdui.0'
        }
      },
      app
    );

    assert.equal(app.routes.length, 1);

    await app.routes[0].handler(
      {
        user: 'admin',
        isAuthenticated: () => true,
        params: {newsId: '123', attachmentId: '456'}
      },
      {
        set() {
          return this;
        },
        status(code) {
          statusCode = code;
          return this;
        },
        send() {
          return this;
        }
      }
    );

    assert.equal(statusCode, 503);
  }
});
