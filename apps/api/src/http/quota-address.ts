/**
 * Where a request came from. Each proxy adds the address it was called from to the end of X-Forwarded-For. So with two
 * trusted ones the client is the second from the end, and whatever stands before that can be made up by the client.
 */
export function clientAddress(forwardedFor: string | undefined, socketAddress: string | undefined, trustedProxies: number): string {
  const forwarded = trustedProxies > 0 ? forwardedFor?.split(',').at(-trustedProxies)?.trim() : undefined;
  // A list that is too short did not come through all of the proxies, so nothing in it can be trusted.
  return forwarded || socketAddress || 'unknown';
}

/**
 * The part of an address that identifies one connection. A single IPv6 customer controls at least
 * a /64, so counting full addresses would hand out a fresh quota for every request.
 */
export function quotaAddress(address: string): string {
  const [ip = ''] = address.toLowerCase().split('%');
  // Some proxies write the port behind the address. It is another one for every connection, and would make each a new address.
  const ipv4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)(?::\d+)?$/.exec(ip);
  if (ipv4?.[1]) return ipv4[1];
  if (!ip.includes(':')) return ip;
  const [head = '', tail = ''] = ip.split('::');
  const left = head.split(':').filter(Boolean);
  const right = tail.split(':').filter(Boolean);
  const zeros = ip.includes('::') ? Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0') : [];
  const groups = [...left, ...zeros, ...right].slice(0, 4).map((group) => group.replace(/^0+(?=.)/, ''));
  return `${groups.join(':')}::/64`;
}
