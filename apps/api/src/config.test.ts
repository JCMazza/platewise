import { expect, it } from 'vitest';
import { loadConfig } from './config';

it.each([
  [undefined, 0],
  ['0', 0],
  ['1', 1],
  ['2', 2],
  ['false', 0],
  ['true', 1],
])('reads TRUST_PROXY=%s as %d proxies in front of the server', (value, proxies) => {
  expect(loadConfig({ TRUST_PROXY: value }).TRUST_PROXY).toBe(proxies);
});

it.each(['-1', '1.5', 'maybe'])('does not start with TRUST_PROXY=%s', (value) => {
  expect(() => loadConfig({ TRUST_PROXY: value })).toThrow(/TRUST_PROXY/);
});
