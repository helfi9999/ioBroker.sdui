'use strict';

const { BlockList, isIP } = require('node:net');

const blocked = new BlockList();

const ranges = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4]
];

for (const [address, prefix] of ranges) {
  blocked.addSubnet(address, prefix, 'ipv4');
}

function isAllowedPublicIp(address) {
  if (typeof address !== 'string' || isIP(address) !== 4) {
    return false;
  }

  return !blocked.check(address, 'ipv4');
}

module.exports = { isAllowedPublicIp };
