import ipaddr from 'ipaddr.js';
import type { FastifyRequest } from 'fastify';
import type { Settings } from './settings.ts';

const parse = (ip: string) => ipaddr.process(ip.replace(/%.*$/, ''));
export function inList(ip: string, list: string[]) {
  let a; try { a = parse(ip); } catch { return false; }
  return list.some((x) => {
    try { const [net, bits] = x.includes('/') ? ipaddr.parseCIDR(x) : [parse(x), 0] as const; return net.kind() === a.kind() && (x.includes('/') ? a.match(net as never, bits) : a.toString() === net.toString()); } catch { return false; }
  });
}
export function isPrivate(ip: string) {
  try { return ['private', 'loopback', 'uniqueLocal', 'linkLocal'].includes(parse(ip).range()); } catch { return false; }
}
/** The network to trust when a parent says "yes, that is my proxy". Docker hands out changing addresses, so take the whole network. */
export function proxyNetwork(ip: string) {
  const a = parse(ip).toString();
  const p = a.split('.');
  return p.length !== 4 ? a : p[0] === '172' ? `${p[0]}.${p[1]}.0.0/16` : a;
}

/** Fastify's req.ip already honors trusted proxies only. This adds what is left to decide. */
export function whereFrom(req: FastifyRequest, settings: Settings) {
  const peer = req.socket.remoteAddress ?? '', forwarded = !!(req.headers['x-forwarded-for'] || req.headers.forwarded || req.headers['x-real-ip']);
  const untrustedProxy = forwarded && !inList(peer, settings.get('trustedProxies'));
  // Behind a proxy nobody vouched for, everyone would look local. Treat that as outside.
  return { ip: req.ip, untrustedProxy: untrustedProxy ? peer : null, local: !untrustedProxy && (isPrivate(req.ip) || inList(req.ip, settings.get('homeNetworks'))) };
}

/** The address the browser is really using. PUBLIC_URL wins when the host matches, since TLS ends at the proxy. */
export function originOf(req: FastifyRequest, settings: Settings) {
  const pub = settings.get('publicUrl');
  if (pub) { const u = new URL(pub); if (u.host === req.host) return u.origin; }
  return `${req.protocol}://${req.host}`;
}
