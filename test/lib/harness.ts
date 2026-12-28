process.env.TZ = 'America/Chicago';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { InjectOptions } from 'fastify';
import WebSocket from 'ws';
import yazl from 'yazl';
import { createApp } from '../../server/app.ts';

export const PASSWORD = 'correct horse battery';
/** A Wednesday, 3:00 pm. */
export const START = new Date(2026, 5, 10, 15, 0).getTime();
export const manifest = (id: string, min: number, max: number, extra: object = {}) => ({ schema: 1, id, title: `Item ${id}`, type: 'html5', entry: 'index.html', section: 'arcade', ages: { min, max }, license: 'Apache-2.0', ...extra });
export function folder(root: string, m: { id: string }, files: Record<string, string> = {}) {
  const d = path.join(root, m.id); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'manifest.json'), JSON.stringify(m));
  for (const [f, v] of Object.entries({ 'index.html': '<head></head><h1>hi</h1>', ...files })) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), v); }
  return d;
}
export const zip = (files: Record<string, string | Buffer>, tweak?: (z: yazl.ZipFile) => void) => new Promise<Buffer>((ok) => {
  const z = new yazl.ZipFile(), out: Buffer[] = [];
  for (const [n, v] of Object.entries(files)) z.addBuffer(Buffer.from(v), n);
  tweak?.(z); z.end(); z.outputStream.on('data', (c: Buffer) => out.push(c)).on('end', () => ok(Buffer.concat(out)));
});

type Jar = Record<string, string>;
export async function start(env: NodeJS.ProcessEnv = {}, data = fs.mkdtempSync(path.join(os.tmpdir(), 'famnet-test-'))) {
  const clock = { now: START };
  const builtin = path.join(data, 'builtin'); fs.mkdirSync(builtin, { recursive: true });
  const web = path.join(data, 'web'); fs.mkdirSync(path.join(web, 'assets'), { recursive: true });
  for (const p of ['admin', 'portal', 'enroll']) fs.writeFileSync(path.join(web, `${p}.html`), `<title>${p}</title>`);
  const { app, ctx } = await createApp({ data, env, builtin, web, quiet: true, now: () => clock.now });
  const browser = (extra: object = {}) => {
    const jar: Jar = {};
    const call = async (method: InjectOptions['method'], url: string, body?: unknown, o: { headers?: Record<string, string>; ip?: string } = {}) => {
      const r = await app.inject({ method, url, remoteAddress: o.ip ?? '192.168.1.20', cookies: jar, headers: { host: 'famnet.test', origin: 'http://famnet.test', ...(body !== undefined && !Buffer.isBuffer(body) ? { 'content-type': 'application/json' } : {}), ...extra, ...o.headers }, payload: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
      for (const c of r.cookies) if (c.value && c.maxAge !== 0 && !(c.expires && c.expires.getTime() < Date.now())) jar[c.name] = c.value; else delete jar[c.name];
      let json: any = null; try { json = r.json(); } catch { /* not json */ }
      return { status: r.statusCode, json, text: r.body, headers: r.headers };
    };
    return { jar, get: (u: string, o?: object) => call('GET', u, undefined, o), post: (u: string, b?: unknown, o?: object) => call('POST', u, b ?? {}, o), put: (u: string, b?: unknown, o?: object) => call('PUT', u, b ?? {}, o), del: (u: string, o?: object) => call('DELETE', u, undefined, o), call };
  };
  type Browser = ReturnType<typeof browser>;
  const setup = async () => { const parent = browser(); const r = await parent.post('/api/public/setup', { code: ctx.setupCode(), username: 'Parent', password: PASSWORD }); if (r.status !== 200) throw new Error(r.text); return parent; };
  const kid = async (parent: Browser, nickname: string, birthday: string, groupId: string, overrides: object = {}, secret?: string) => {
    const r = await parent.post('/api/admin/profiles', { nickname, avatar: 'fox', birthday, groupId, overrides, ...(secret ? { secret } : {}) }); if (r.status !== 200) throw new Error(r.text); return r.json.id as number;
  };
  const enroll = async (parent: Browser, name: string, profileIds: number[]) => { const c = await parent.post('/api/admin/devices/code', { name, profileIds }); const b = browser(); const r = await b.post('/api/public/enroll', { code: c.json.code }); if (r.status !== 200) throw new Error(r.text); return b; };
  let port = 0;
  /** A real WebSocket, with a queue of messages. */
  const socket = async (b: Browser, origin = 'http://famnet.test') => {
    if (!port) { await app.listen({ port: 0, host: '127.0.0.1' }); port = (app.server.address() as { port: number }).port; }
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/kid/live`, { headers: { host: 'famnet.test', origin, cookie: Object.entries(b.jar).map(([k, v]) => `${k}=${v}`).join('; ') } });
    const got: any[] = [], waiters: ((m: any) => void)[] = [];
    ws.on('message', (m) => { const x = JSON.parse(String(m)); const w = waiters.shift(); if (w) w(x); else got.push(x); });
    const closed = new Promise<number>((ok) => ws.on('close', (c) => ok(c)));
    const opened = await new Promise<boolean>((ok) => { ws.on('open', () => ok(true)); ws.on('error', () => ok(false)); });
    const next = () => got.length ? Promise.resolve(got.shift()) : new Promise<any>((ok, no) => { waiters.push(ok); setTimeout(() => no(new Error('no message')), 4000).unref(); });
    return { ws, opened, next, closed, beat: async (open: string | null = null) => { ws.send(JSON.stringify({ open })); let m; do m = await next(); while (m.type !== 'state'); return m.state; } };
  };
  return { app, ctx, clock, data, builtin, browser, setup, kid, enroll, socket, stop: async () => { await app.close(); fs.rmSync(data, { recursive: true, force: true }); } };
}
export const minutes = (n: number) => n * 60_000;
