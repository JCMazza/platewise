import { expect, it } from 'vitest';
import { clientAddress, quotaAddress } from './quota-address';

it.each([
  ['203.0.113.7', '203.0.113.7'],
  ['::ffff:203.0.113.7', '203.0.113.7'],
  ['203.0.113.7:51234', '203.0.113.7'],
  ['::ffff:203.0.113.7:51234', '203.0.113.7'],
  ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
  ['2001:0db8:1:2::9', '2001:db8:1:2::/64'],
  ['2001:db8::1', '2001:db8:0:0::/64'],
  ['fe80::1%eth0', 'fe80:0:0:0::/64'],
  ['::1', '0:0:0:0::/64'],
])('counts %s as %s', (address, expected) => {
  expect(quotaAddress(address)).toBe(expected);
});

const CLIENT = '203.0.113.7';
const SOCKET = '10.0.0.1';

it.each([
  ['one proxy that overwrites the header', CLIENT, 1],
  ['one proxy that adds to what the client made up', `198.51.100.1, 198.51.100.2, ${CLIENT}`, 1],
  ['two proxies in a row', `${CLIENT}, 10.0.0.2`, 2],
  ['two proxies in a row and an address the client made up', `198.51.100.1,${CLIENT},10.0.0.2`, 2],
])('finds the client behind %s', (_, forwardedFor, trustedProxies) => {
  expect(clientAddress(forwardedFor, SOCKET, trustedProxies)).toBe(CLIENT);
});

it.each([
  ['no proxy is trusted', CLIENT, 0],
  ['the header is missing', undefined, 1],
  ['the header is empty', '', 1],
  ['the header names fewer addresses than there are proxies', CLIENT, 2],
])('goes by the connection itself when %s', (_, forwardedFor, trustedProxies) => {
  expect(clientAddress(forwardedFor, SOCKET, trustedProxies)).toBe(SOCKET);
  expect(clientAddress(forwardedFor, undefined, trustedProxies)).toBe('unknown');
});
