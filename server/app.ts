import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Fastify, { LogController, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import websocket from '@fastify/websocket';
import multipart from '@fastify/multipart';
import send from '@fastify/send';
import { Db } from './db.ts';
import { Settings } from './settings.ts';
import { Content, type Item } from './content.ts';
import { ScreenTime, settingsOf, type Profile } from './time.ts';
import { Live } from './live.ts';
import { Lockout, same, sha, token } from './crypto.ts';
import { inList, originOf, whereFrom } from './net.ts';
import { publicRoutes } from './routes-public.ts';
import { kidRoutes } from './routes-kid.ts';
import { adminRoutes } from './routes-admin.ts';
import { Backups } from './backups.ts';
import { Library } from './library.ts';
import { Creations } from './creations.ts';
import manifestSchema from '../shared/manifest.schema.json' with { type: 'json' };
import pkg from '../package.json' with { type: 'json' };

export interface Device { id: number; name: string; kind: string }
export interface Parent { id: number; username: string; session: string }
export interface Kid { profile: Profile; session: string; device: Device }
declare module 'fastify' { interface FastifyRequest { device: Device | null; kid: Kid | null; parent: Parent | null } }

export interface Options { data: string; env?: NodeJS.ProcessEnv; web?: string; builtin?: string; now?: () => number; quiet?: boolean }
const ROOT = path.resolve(import.meta.dirname, '..');
export const VERSION = pkg.version.replace(/\.0$/, '');
export const REPO = pkg.repository.url.replace(/^.*github\.com\/|\.git$/g, '');

export async function createApp(o: Options) {
  const env = o.env ?? process.env, now = o.now ?? Date.now, web = o.web ?? path.join(ROOT, 'dist');
  fs.mkdirSync(path.join(o.data, 'secrets'), { recursive: true, mode: 0o700 });
  const db = new Db(path.join(o.data, 'famnet.db'));
  const settings = new Settings(db, env);
  const content = new Content(db, o.builtin ?? path.join(ROOT, 'content'), o.data, manifestSchema);
  content.scan();
  const time = new ScreenTime(db), live = new Live(), library = new Library(o.data, env.KIWIX_DIR || '/usr/local/bin'), creations = new Creations(db, o.data), lock = new Lockout(db), backups = new Backups(db, settings, o.data);

  const app = Fastify({
    logger: o.quiet ? false : {
      level: env.LOG_LEVEL || 'info',
      // Addresses can hold content signatures, so log only the first part of the path. Never headers or bodies.
      serializers: { req: (r) => ({ method: r.method, path: r.url?.split('?')[0].replace(/^\/c\/[^/]+/, '/c/-') }), res: (r) => ({ status: r.statusCode }) },
    },
    logController: new LogController({ disableRequestLogging: true }), // problems are still logged
    trustProxy: (ip: string) => inList(ip, settings.get('trustedProxies')),
    bodyLimit: 1024 * 1024,
  });

  content.books = () => library.books.map((b) => library.manifest(b));
  /** Reads the books again, then the content list, then tells open portals. */
  const readBooks = async () => { await library.refresh(); content.scan(); ctx.refresh(); };

  // --- shared context
  const key = crypto.randomBytes(32); // content links do not outlive a restart; the portal asks for a new one
  const ctx = {
    app, db, settings, content, library, creations, readBooks, time, live, lock, backups, now, env, data: o.data,
    paused: () => settings.raw('paused') === 'true',
    setupNeeded: () => !db.get('SELECT 1 FROM parents'),
    setupCode: () => {
      const f = path.join(o.data, 'secrets', 'setup-code.txt');
      if (!fs.existsSync(f)) fs.writeFileSync(f, String(crypto.randomInt(1e8)).padStart(8, '0'), { mode: 0o600 });
      return fs.readFileSync(f, 'utf8').trim();
    },
    clearSetupCode: () => fs.rmSync(path.join(o.data, 'secrets', 'setup-code.txt'), { force: true }),
    profile: (id: number) => db.get<Profile>('SELECT * FROM profiles WHERE id = ?', id),
    state: (p: Profile) => time.state(p, ctx.paused(), now()),
    pushState: (c: Parameters<Parameters<Live['each']>[0]>[0], force = false) => {
      const p = ctx.profile(c.profileId);
      if (!p) return;
      const s = ctx.state(p);
      live.send(c, { type: 'state', state: s }, JSON.stringify([s.allowed, s.reason, s.total, s.opensAt, s.blockedSections]), force);
    },
    push: (profileId?: number) => live.each((c) => { if (profileId === undefined || c.profileId === profileId) ctx.pushState(c, true); }),
    /** Tells open portals to reload what they show, after a parent changed a profile or content. */
    refresh: (profileId?: number) => live.each((c) => { if (profileId === undefined || c.profileId === profileId) live.send(c, { type: 'refresh' }, `r${token()}`); }),
    setCookie: (req: FastifyRequest, reply: FastifyReply, name: string, value: string, maxAge: number, sameSite: 'strict' | 'lax' = 'strict') =>
      reply.setCookie(name, value, { path: '/', httpOnly: true, sameSite, secure: originOf(req, settings).startsWith('https:'), maxAge }),
    startParentSession: (req: FastifyRequest, reply: FastifyReply, parentId: number) => {
      const t = token(), days = 14;
      db.run('DELETE FROM parent_sessions WHERE expires < ?', now());
      db.run('INSERT INTO parent_sessions VALUES (?, ?, ?, ?)', sha(t), parentId, now(), now() + days * 864e5);
      ctx.setCookie(req, reply, 'famnet_parent', t, days * 86400);
    },
    /** A link that works for one item and one session. It is checked again on every request. */
    link: (kind: 'k' | 'p', session: string, id: string) => {
      const body = `${kind}.${session}.${Math.floor(now() / 1000) + 12 * 3600}`;
      return `/c/${body}.${crypto.createHmac('sha256', key).update(`${body}/${id}`).digest('base64url')}/${id}/`;
    },
  };

  const readDevice = (req: FastifyRequest): Device | null => {
    const t = req.headers['x-famnet-device'] ?? req.cookies.famnet_device;
    if (typeof t !== 'string' || !t) return null;
    const d = db.get<Device & { last_seen: number | null }>('SELECT id, name, kind, last_seen FROM devices WHERE token = ? AND revoked IS NULL', sha(t));
    if (d && (d.last_seen ?? 0) < now() - 30_000) db.run('UPDATE devices SET last_seen = ? WHERE id = ?', now(), d.id);
    return d ?? null;
  };
  const kidSession = (id: string): Kid | null => {
    const s = db.get<{ profile_id: number; device_id: number; name: string; kind: string }>(
      `SELECT s.profile_id, s.device_id, d.name, d.kind FROM kid_sessions s JOIN devices d ON d.id = s.device_id AND d.revoked IS NULL
       JOIN device_profiles dp ON dp.device_id = s.device_id AND dp.profile_id = s.profile_id WHERE s.id = ?`, id);
    const profile = s && ctx.profile(s.profile_id);
    return profile ? { profile, session: id, device: { id: s.device_id, name: s.name, kind: s.kind } } : null;
  };
  const parentSession = (id: string): Parent | null =>
    db.get<Parent>('SELECT p.id, p.username, s.id AS session FROM parent_sessions s JOIN parents p ON p.id = s.parent_id WHERE s.id = ? AND s.expires > ?', id, now()) ?? null;

  await app.register(cookie);
  await app.register(websocket, { options: { maxPayload: 4096 } });
  await app.register(multipart, { limits: { files: 1, fields: 0 } });
  app.decorateRequest('device', null); app.decorateRequest('kid', null); app.decorateRequest('parent', null);

  // --- one gate for every request. A path that matches nothing here is refused.
  const refuse = (reply: FastifyReply, code: number, error: string, extra: object = {}) => reply.code(code).send({ error, ...extra });
  app.addHook('onRequest', async (req, reply) => {
    reply.headers({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow' });
    const p = req.url.split('?')[0];
    if (!p.startsWith('/api/')) return; // pages, assets and /c/ check for themselves below
    reply.header('cache-control', 'no-store');
    const from = req.headers.origin;
    if (from && (req.method !== 'GET' || req.headers.upgrade)) {
      let ok = false; try { ok = new URL(from).host === req.host; } catch { /* "null" from sandboxed content */ }
      if (!ok) return refuse(reply, 403, 'This request came from another page.');
    }
    if (p.startsWith('/api/public/')) { req.device = readDevice(req); return; }
    if (p.startsWith('/api/parent/') || p.startsWith('/api/admin/')) {
      if (!settings.get('adminRemote') && !whereFrom(req, settings).local) return refuse(reply, 403, 'FamNet Admin only works from your home network.', { code: 'network' });
      const t = req.cookies.famnet_parent; if (t) req.parent = parentSession(sha(t));
      if (p.startsWith('/api/admin/') && !req.parent) return refuse(reply, 401, 'Sign in first.');
      return;
    }
    if (p.startsWith('/api/device/') || p.startsWith('/api/kid/')) {
      req.device = readDevice(req);
      if (!req.device) return refuse(reply, 401, 'This device is not set up.', { code: 'device' });
      if (p.startsWith('/api/device/')) return;
      const t = req.cookies.famnet_kid, k = t ? kidSession(sha(t)) : null;
      if (!k || k.device.id !== req.device.id) return refuse(reply, 401, 'Pick who you are first.', { code: 'kid' });
      req.kid = k;
      // Out of time: only the clock, signing out, and a short moment to finish saving.
      if (/^\/api\/kid\/(me|live|signout)$/.test(p) || (/^\/api\/kid\/(save|creation)$/.test(p) && time.recent(k.profile.id, now()))) return;
      if (!ctx.state(k.profile).allowed) return refuse(reply, 403, 'FamNet is resting right now.', { code: 'time' });
      return;
    }
    return refuse(reply, 404, 'Not found.');
  });
  app.setErrorHandler((e: Error & { statusCode?: number }, req, reply) => {
    const code = e.statusCode && e.statusCode < 500 ? e.statusCode : 500;
    if (code === 500) req.log.error({ name: e.name, message: e.message, stack: e.stack }, 'request failed');
    return reply.code(code).send({ error: code === 500 ? 'Something went wrong on the server.' : e.message });
  });
  app.setNotFoundHandler((_, reply) => reply.code(404).send({ error: 'Not found.' }));

  // --- content: sandboxed, reachable only through a signed link
  const sdk = fs.readFileSync(path.join(import.meta.dirname, 'famnet-sdk.js'), 'utf8');
  app.get('/c/:sig/:id/*', async (req, reply) => {
    const { sig, id, '*': rel } = req.params as { sig: string; id: string; '*': string };
    const [kind, session, exp, mac] = sig.split('.');
    const want = crypto.createHmac('sha256', key).update(`${kind}.${session}.${exp}/${id}`).digest('base64url');
    if (!mac || !same(mac, want) || Number(exp) * 1000 < now()) return refuse(reply, 403, 'This link has expired.');
    let item: Item | null = null, store: Record<string, string> = {}, look = {};
    if (kind === 'k') {
      const k = kidSession(session);
      if (!k) return refuse(reply, 401, 'Signed out.');
      item = content.can(k.profile, id);
      const st = ctx.state(k.profile);
      if (!st.allowed || (item && st.blockedSections.includes(item.section))) return refuse(reply, 403, 'FamNet is resting right now.');
      if (rel === '__famnet.js') {
        store = Object.fromEntries(db.all<{ key: string; value: string }>("SELECT key, value FROM saves WHERE profile_id = ? AND content_id = ? AND kind = 'store'", k.profile.id, id).map((r) => [r.key, r.value]));
        const s = settingsOf(k.profile);
        look = { look: s.look, mode: s.mode };
      }
    } else if (kind === 'p' && parentSession(session)) item = content.get(id);
    if (!item) return refuse(reply, 404, 'Not found.');

    const origin = originOf(req, settings), base = `${origin}/c/${sig}/${id}/`, src = `${base} data: blob:`;
    // The sources name this item's own signed folder, so content cannot reach the API or another item.
    reply.headers({
      'access-control-allow-origin': '*', 'cache-control': 'private, max-age=3600',
      'content-security-policy': `default-src 'none'; script-src ${src} 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; style-src ${src} 'unsafe-inline'; img-src ${src}; font-src ${src}; media-src ${src}; connect-src ${src}; worker-src ${src}; form-action 'none'; base-uri 'none'; frame-ancestors ${origin}; sandbox allow-scripts`,
    });
    if (rel === '__famnet.js') {
      const js = (x: unknown) => JSON.stringify(x).replace(/</g, '\\u003c');
      return reply.header('cache-control', 'no-store').type('text/javascript').send(sdk.replace('/*STATE*/{}', () => js(store)).replace('/*THEME*/{}', () => js(look)));
    }
    const inject = `<script src="${base}__famnet.js"></script>`, book = item.source === 'zim' ? library.get(id) : null;
    if (item.source === 'zim') return book ? library.send(req, reply, book, req.raw.url!.slice(`/c/${sig}/${id}/`.length), base, inject) : refuse(reply, 404, 'Not found.');
    return sendFile(req, reply, item.dir, rel || item.entry, inject);
  });

  /** Serves one file inside root. Links that lead outside are refused even if they appear after the scan. */
  async function sendFile(req: FastifyRequest, reply: FastifyReply, root: string, rel: string, inject?: string) {
    const file = path.resolve(root, rel);
    let real: string; try { real = fs.realpathSync(file); } catch { return refuse(reply, 404, 'Not found.'); }
    const home = fs.realpathSync(root);
    if (!real.startsWith(home + path.sep) || path.relative(home, real).split(path.sep).some((x) => x.startsWith('.')) || !fs.statSync(real).isFile()) return refuse(reply, 404, 'Not found.');
    if (inject && /\.html?$/i.test(real)) {
      const html = await fs.promises.readFile(real, 'utf8');
      const at = /<head[^>]*>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html), i = at ? at.index + at[0].length : 0;
      return reply.header('cache-control', 'no-store').type('text/html; charset=utf-8').send(html.slice(0, i) + inject + html.slice(i));
    }
    const r = await send(req.raw, encodeURI(path.relative(home, real).split(path.sep).join('/')).replace(/[?#]/g, encodeURIComponent), { root: home, cacheControl: false, index: false, dotfiles: 'ignore' });
    return reply.code(r.statusCode).headers(r.headers).send(r.stream);
  }

  // --- pages
  const page = (req: FastifyRequest, reply: FastifyReply, name: string) => {
    const origin = originOf(req, settings);
    return reply.headers({
      'cache-control': 'no-store', 'cross-origin-opener-policy': 'same-origin', 'x-frame-options': 'DENY',
      'content-security-policy': `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; frame-src ${origin}/c/; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
    }).type('text/html; charset=utf-8').send(fs.createReadStream(path.join(web, `${name}.html`)));
  };
  app.get('/assets/*', async (req, reply) => {
    reply.header('cache-control', 'public, max-age=31536000, immutable');
    return sendFile(req, reply, path.join(web, 'assets'), (req.params as { '*': string })['*']);
  });
  app.get('/favicon.svg', (req, reply) => sendFile(req, reply, web, 'favicon.svg'));
  app.get('/healthz', () => ({ ok: true }));
  for (const u of ['/admin', '/admin/*', '/login']) app.get(u, (req, reply) => page(req, reply, 'admin'));
  // Without a valid device there is nothing here but the set-up page.
  app.get('/*', (req, reply) => {
    if (req.url.startsWith('/api/')) return refuse(reply, 404, 'Not found.');
    if (ctx.setupNeeded()) return reply.redirect('/admin');
    return page(req, reply, readDevice(req) ? 'portal' : 'enroll');
  });

  void readBooks(); // the reader starts in the background; books appear when it is ready
  publicRoutes(ctx); kidRoutes(ctx); adminRoutes(ctx, sendFile);

  // The clock runs here, so a silent or stopped client still gets cut off.
  const tick = setInterval(() => live.each((c) => { if (!kidSession(c.sessionId)) c.ws.close(4001, 'revoked'); else ctx.pushState(c); }), 2000);
  const daily = setInterval(() => { backups.auto(now()); creations.sweep(now()); }, 3600_000);
  backups.auto(now()); creations.sweep(now());
  app.addHook('onClose', async () => { clearInterval(tick); clearInterval(daily); live.each((c) => c.ws.terminate()); await library.close(); db.close(); });
  return { app, ctx };
}
export type Ctx = Awaited<ReturnType<typeof createApp>>['ctx'];
export type SendFile = (req: FastifyRequest, reply: FastifyReply, root: string, rel: string) => Promise<unknown>;
