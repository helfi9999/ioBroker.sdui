'use strict';

const dns = require('node:dns');
const { isAllowedPublicIp } = require('./attachment-ip');

function createSafeLookup(expectedHostname, resolver = dns.lookup) {
  return (hostname, options, callback) => {
    if (hostname !== expectedHostname) {
      callback(new Error('Unexpected download hostname'));
      return;
    }

    resolver(hostname, { all: true, family: 4 }, (err, addresses) => {
      if (err) {
        callback(new Error('Download DNS lookup failed'));
        return;
      }

      if (!Array.isArray(addresses) || addresses.length === 0 ||
          addresses.some(entry =>
            entry.family !== 4 ||
            !isAllowedPublicIp(entry.address))) {
        callback(new Error('Download DNS address not permitted'));
        return;
      }

      callback(null, addresses[0].address, 4);
    });
  };
}

module.exports = { createSafeLookup };
