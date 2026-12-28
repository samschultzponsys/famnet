import type { Ctx } from './app.ts';
import { checkSecret, sha, token } from './crypto.ts';
import { UserError, type Item } from './content.ts';
import { dayOf, settingsOf, type Profile } from './time.ts';
import { discover } from './discover.ts';
import fs from 'node:fs';
import { REPO, VERSION } from './app.ts';
import { APP_FILES, cleanOptions, sendPackage } from './laptop.ts';
import { ACCENTS } from '../shared/avatars.ts';

const SAVE = { value: 256 * 1024, keys: 500, total: 20 * 1024 * 1024 };

export function kidRoutes(ctx: Ctx) {
  const { app, db, settings, content, library, creations, time, live, lock, now } = ctx;

  // --- picking who you are, on an enrolled device
  /** The laptop app asks this now and then. It keeps the answer, so it still works with no network. */
  const NOTES = (() => { try { return new RegExp(`^## ${VERSION.replace('.', '\\.')}\\b[^\\n]*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(fs.readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'))?.[1].trim().slice(0, 8000) ?? ''; } catch { return ''; } })();
  app.get('/api/device/app', (req) => {
    const v = String(req.headers['x-famnet-app'] ?? ''), d = req.device!;
    if (/^\d+\.\d+ [a-z]{1,10}$/.test(v)) db.run('UPDATE devices SET client = ? WHERE id = ? AND client IS NOT ?', v, d.id, v);
    const row = db.get<{ options: string }>('SELECT options FROM devices WHERE id = ?', d.id)!;
    return { name: d.name, options: cleanOptions(JSON.parse(row.options)), pin: settings.raw('appPin') ?? null, sites: [], update: APP_FILES ? { version: VERSION, notes: NOTES, files: APP_FILES } : null };
  });
  app.get<{ Params: { name: string } }>('/api/device/app/package/:name', (req, reply) => (req.device!.kind === 'client' ? sendPackage(reply, REPO, VERSION, req.params.name, settings.get('githubToken')) : reply.code(404).send({ error: 'Not found.' })));
  app.get('/api/device/profiles', (req) => ({
    device: req.device!.name, app: req.device!.kind === 'client',
    profiles: db.all<Profile>('SELECT p.* FROM profiles p JOIN device_profiles d ON d.profile_id = p.id WHERE d.device_id = ? ORDER BY p.birthday DESC', req.device!.id)
      .map((p) => { const s = settingsOf(p); return { id: p.id, nickname: p.nickname, avatar: p.avatar, look: s.look, mode: s.mode, signIn: s.signIn }; }),
  }));
  app.post<{ Body: { profileId: number; secret?: string } }>('/api/device/signin', { schema: { body: { type: 'object', required: ['profileId'], additionalProperties: false, properties: { profileId: { type: 'integer' }, secret: { type: 'string', maxLength: 200 } } } } }, async (req, reply) => {
    const { profileId, secret = '' } = req.body, device = req.device!;
    const p = db.get<Profile>('SELECT p.* FROM profiles p JOIN device_profiles d ON d.profile_id = p.id WHERE d.device_id = ? AND p.id = ?', device.id, profileId);
    if (!p) throw Object.assign(new Error('That profile is not on this device.'), { statusCode: 403 });
    const how = settingsOf(p).signIn;
    if (how !== 'picture') {
      const k = `kid:${device.id}:${p.id}`, wait = lock.wait(k, now());
      if (wait) return reply.code(429).send({ error: 'Too many tries. Take a little break.', wait });
      lock.begin(k, now());
      const [kind, hash] = (p.secret ?? ':').split(':');
      if (kind !== how) throw new UserError(`Ask a parent to set your ${how === 'pin' ? 'PIN' : 'password'}.`);
      if (!(await checkSecret(secret, hash))) return reply.code(400).send({ error: "That's not it. Try again.", wait: lock.wait(k, now()) });
      lock.clear(k);
    }
    const t = token();
    if (req.cookies.famnet_kid) db.run('DELETE FROM kid_sessions WHERE id = ?', sha(req.cookies.famnet_kid));
    db.run('INSERT INTO kid_sessions VALUES (?, ?, ?, ?)', sha(t), p.id, device.id, now());
    ctx.setCookie(req, reply, 'famnet_kid', t, 30 * 86400);
    return { ok: true };
  });
  app.post('/api/kid/signout', (req, reply) => {
    db.run('DELETE FROM kid_sessions WHERE id = ?', req.kid!.session);
    live.drop((c) => c.sessionId === req.kid!.session, 'signedout');
    reply.clearCookie('famnet_kid', { path: '/' }); return { ok: true };
  });

  // --- everything the portal shows
  const card = (i: Item, favs: Set<string>) => ({ id: i.id, title: i.title, description: i.description ?? '', section: i.section, address: i.address ?? null, thumb: !!i.thumb, book: i.source === 'zim', tags: i.tags ?? [], favorite: favs.has(i.id), size: i.size ?? null });
  app.get('/api/kid/me', (req) => {
    const p = req.kid!.profile, s = settingsOf(p), state = ctx.state(p);
    return { nickname: p.nickname, avatar: p.avatar, look: s.look, mode: s.mode, addressBar: s.addressBar, signIn: s.signIn, accent: p.accent, myStuff: !s.hiddenSections.includes('mystuff'), app: req.kid!.device.kind === 'client', state };
  });
  app.put<{ Body: { accent: string } }>('/api/kid/accent', { schema: { body: { type: 'object', required: ['accent'], properties: { accent: { enum: [...ACCENTS] } } } } }, (req) => { db.run('UPDATE profiles SET accent = ? WHERE id = ?', req.body.accent, req.kid!.profile.id); return { ok: true }; });
  app.get('/api/kid/home', (req) => {
    const p = req.kid!.profile, items = content.visibleTo(p);
    const today = dayOf(now()), favs = new Set(db.all<{ content_id: string }>('SELECT content_id FROM favorites WHERE profile_id = ?', p.id).map((r) => r.content_id));
    const recent = db.all<{ content_id: string }>('SELECT content_id FROM opens WHERE profile_id = ? ORDER BY last DESC LIMIT 12', p.id).map((r) => r.content_id).filter((id) => items.some((i) => i.id === id));
    return { items: items.map((i) => card(i, favs)), recent, discoveries: discover(db, p.id, items, today, now()) };
  });
  const need = (p: Profile, id: string) => { const i = content.can(p, id); if (!i) throw Object.assign(new Error("That's not on your FamNet."), { statusCode: 404 }); return i; };
  app.get<{ Params: { id: string } }>('/api/kid/thumb/:id', (req, reply) => {
    const i = need(req.kid!.profile, req.params.id);
    const icon = i.source === 'zim' ? library.get(i.id)?.icon : null; if (icon) return reply.type('image/png').send(icon);
    if (!i.thumb) return reply.code(404).send({ error: 'Not found.' });
    // Goes through the content route, so an untrusted SVG never runs with the portal's rights.
    return reply.redirect(`${ctx.link('k', req.kid!.session, i.id)}${i.thumb}`);
  });
  app.post<{ Params: { id: string } }>('/api/kid/launch/:id', (req) => {
    const { profile: p, session } = req.kid!, i = need(p, req.params.id);
    if (ctx.state(p).blockedSections.includes(i.section)) throw Object.assign(new Error("You've used up your time here for today."), { statusCode: 403 });
    db.run('INSERT INTO opens VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET last = excluded.last', p.id, i.id, now());
    return { base: ctx.link('k', session, i.id), entry: i.entry, title: i.title, section: i.section, size: i.size ?? null };
  });
  app.put<{ Params: { id: string } }>('/api/kid/favorite/:id', (req) => { const p = req.kid!.profile; db.run('INSERT OR IGNORE INTO favorites VALUES (?, ?, ?)', p.id, need(p, req.params.id).id, now()); return { ok: true }; });
  app.delete<{ Params: { id: string } }>('/api/kid/favorite/:id', (req) => { db.run('DELETE FROM favorites WHERE profile_id = ? AND content_id = ?', req.kid!.profile.id, req.params.id); return { ok: true }; });

  // --- address bar. Names ending in .fam are answered here and never reach DNS.
  const readable = (p: Profile, items = content.visibleTo(p)) => (ctx.state(p).blockedSections.includes('library') ? [] : items.filter((i) => i.source === 'zim'));
  app.get<{ Querystring: { q?: string } }>('/api/kid/read', async (req) => {
    const q = String(req.query.q ?? '').trim().slice(0, 100), books = readable(req.kid!.profile);
    return { hits: q && books.length ? await library.search(books, q) : [] };
  });
  app.get<{ Querystring: { q?: string } }>('/api/kid/go', (req) => {
    const p = req.kid!.profile;
    if (!settingsOf(p).addressBar) throw Object.assign(new Error('Not found.'), { statusCode: 404 });
    const q = String(req.query.q ?? '').trim().toLowerCase().slice(0, 200), items = content.visibleTo(p);
    const host = q.replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '');
    if (/^[a-z0-9-]+\.fam$/.test(host)) {
      const i = items.find((x) => x.address === host), section = ['library', 'arcade', 'studio', 'museum', 'aquarium', 'pets'].find((s) => `${s}.fam` === host && items.some((x) => x.section === s));
      return i ? { kind: 'open', id: i.id } : section ? { kind: 'section', id: section } : { kind: 'missing', q: host };
    }
    if (/^[a-z]+:\/\//.test(q) || /^[\w-]+(\.[\w-]+)+$/.test(host) && !/\s/.test(q)) return { kind: 'outside', q: host };
    const words = q.split(/\s+/).filter(Boolean);
    const score = (i: Item) => { const t = i.title.toLowerCase(), rest = `${(i.tags ?? []).join(' ')} ${i.section} ${i.description ?? ''}`.toLowerCase(); let n = 0; for (const w of words) { if (t.includes(w)) n += t.startsWith(w) ? 4 : 3; else if (rest.includes(w)) n += 1; else return 0; } return n; };
    return { kind: 'results', q, ids: items.map((i) => [score(i), i.id] as const).filter(([n]) => n).sort((a, b) => b[0] - a[0]).map(([, id]) => id) };
  });

  // --- saves, relayed by the portal for the item that is open
  const saveBody = { schema: { body: { type: 'object', required: ['kind', 'key', 'value'], additionalProperties: false, properties: { id: { type: 'string', maxLength: 60 }, kind: { enum: ['store', 'slot'] }, key: { type: 'string', minLength: 1, maxLength: 200 }, value: { type: ['string', 'null'] } } } } };
  app.post<{ Body: { id: string; kind: string; key: string; value: string | null } }>('/api/kid/save', saveBody, (req) => {
    const p = req.kid!.profile, { id, kind, key, value } = req.body; need(p, id);
    if (value === null) { db.run('DELETE FROM saves WHERE profile_id = ? AND content_id = ? AND kind = ? AND key = ?', p.id, id, kind, key); return { ok: true }; }
    const u = db.get<{ n: number; b: number }>('SELECT count(*) AS n, coalesce(sum(length(value)), 0) AS b FROM saves WHERE profile_id = ? AND content_id = ? AND NOT (kind = ? AND key = ?)', p.id, id, kind, key)!;
    if (value.length > SAVE.value || u.n >= SAVE.keys || u.b + value.length > SAVE.total) throw Object.assign(new Error('That is too big to save.'), { statusCode: 413 });
    db.run('INSERT INTO saves VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET value = excluded.value', p.id, id, kind, key, value);
    return { ok: true };
  });
  app.get<{ Querystring: { id: string; key: string } }>('/api/kid/load', (req) => {
    const p = req.kid!.profile; need(p, String(req.query.id));
    return { value: db.get<{ value: string }>("SELECT value FROM saves WHERE profile_id = ? AND content_id = ? AND kind = 'slot' AND key = ?", p.id, String(req.query.id), String(req.query.key))?.value ?? null };
  });

  // --- My Stuff
  const mine = (p: Profile) => { if (settingsOf(p).hiddenSections.includes('mystuff')) throw Object.assign(new Error('Not found.'), { statusCode: 404 }); return p; };
  app.post<{ Body: { id: string; image: string; title?: string; slot?: string } }>('/api/kid/creation', { bodyLimit: 6 * 1024 * 1024, schema: { body: { type: 'object', required: ['id', 'image'], additionalProperties: false, properties: { id: { type: 'string', maxLength: 60 }, image: { type: 'string' }, title: { type: 'string', maxLength: 80 }, slot: { type: 'string', pattern: '^[\\w-]{1,60}$' } } } } }, (req) => {
    const p = mine(req.kid!.profile), i = need(p, req.body.id);
    return { id: creations.save(p.id, i.id, req.body.image, req.body.title?.trim() || i.title, req.body.slot ?? null, now()) };
  });
  app.get('/api/kid/creations', (req) => {
    const p = mine(req.kid!.profile), can = new Map(content.visibleTo(p).map((i) => [i.id, i.title]));
    return creations.list(p.id).map((c) => ({ id: c.id, title: c.title, at: c.updated, made: can.get(c.content_id) ?? null, from: can.has(c.content_id) ? c.content_id : null, slot: c.slot }));
  });
  type Num = { Params: { id: string } };
  app.get<Num>('/api/kid/creations/:id/image', (req, reply) => { const c = creations.image(mine(req.kid!.profile).id, Number(req.params.id)); return c ? reply.header('cache-control', 'private, no-cache').type(c.type).send(c.data) : reply.code(404).send({ error: 'Not found.' }); });
  app.delete<Num>('/api/kid/creations/:id', (req) => { creations.drop(mine(req.kid!.profile).id, Number(req.params.id), now()); return { ok: true }; });
  app.post<Num>('/api/kid/creations/:id/restore', (req) => { creations.drop(mine(req.kid!.profile).id, Number(req.params.id), null); return { ok: true }; });

  // --- the live line: heartbeats up, clock changes down
  app.get('/api/kid/live', { websocket: true }, (ws, req) => {
    const { profile, session, device } = req.kid!;
    const conn = live.add({ ws, profileId: profile.id, deviceId: device.id, sessionId: session });
    ctx.pushState(conn, true);
    ws.on('error', () => ws.close());
    ws.on('message', (raw) => {
      let m: { open?: unknown }; try { m = JSON.parse(String(raw)); } catch { return; }
      const p = ctx.profile(profile.id); if (!p) return;
      if (ctx.state(p).allowed) time.beat(p.id, (typeof m.open === 'string' && content.can(p, m.open)?.section) || 'home', now());
      ctx.pushState(conn, true);
    });
  });
}
