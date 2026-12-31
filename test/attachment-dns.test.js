'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { createSafeLookup } = require('../lib/attachment-dns');

const host = 'files.example.invalid';

function checkLookup(addresses, requestedHost = host) {
  const resolver = (_hostname, _options, callback) => {
    callback(null, addresses);
  };

  const lookup = createSafeLookup(host, resolver);

  return new Promise(resolve => {
    lookup(requestedHost, {}, (error, address, family) => {
      resolve({
        error: error?.message || null,
        address,
        family
      });
    });
  });
}

test('accepts a public IPv4 address', async () => {
  const result = await checkLookup([
    { address: '1.1.1.1', family: 4 }
  ]);

  assert.equal(result.error, null);
  assert.equal(result.address, '1.1.1.1');
  assert.equal(result.family, 4);
});

test('rejects localhost', async () => {
  const result = await checkLookup([
    { address: '127.0.0.1', family: 4 }
  ]);

  assert.match(result.error, /not permitted/);
});

test('rejects private network', async () => {
  const result = await checkLookup([
    { address: '192.168.1.10', family: 4 }
  ]);

  assert.match(result.error, /not permitted/);
});

test('rejects cloud metadata address', async () => {
  const result = await checkLookup([
    { address: '169.254.169.254', family: 4 }
  ]);

  assert.match(result.error, /not permitted/);
});

test('rejects mixed public and private DNS answers', async () => {
  const result = await checkLookup([
    { address: '1.1.1.1', family: 4 },
    { address: '10.0.0.5', family: 4 }
  ]);

  assert.match(result.error, /not permitted/);
});

test('rejects unexpected hostname', async () => {
  const result = await checkLookup(
    [{ address: '1.1.1.1', family: 4 }],
    'attacker.example.invalid'
  );

  assert.match(result.error, /Unexpected download hostname/);
});

test('rejects empty DNS answer', async () => {
  const result = await checkLookup([]);

  assert.match(result.error, /not permitted/);
});
