import fs from 'node:fs';
import { pipeline } from 'node:stream/promises';
import QRCode from 'qrcode';
import { Ajv } from 'ajv';
import type { Ctx, SendFile } from './app.ts';
import { REPO, VERSION } from './app.ts';
import { AVATARS } from '../shared/avatars.ts';
import { ageOn, contentAge, effective, groupById, groupForAge, GROUPS, previewMove, SECTIONS, type Overrides } from '../shared/groups.ts';
import { UserError, type ContentOverrides } from './content.ts';
import { cleanCode, hashSecret, sha, shortCode, token } from './crypto.ts';
import { originOf, whereFrom } from './net.ts';
import { dayOf, settingsOf, type Profile } from './time.ts';
import { APP_FILES, cleanOptions, type DeviceOptions, sendPackage } from './laptop.ts';
import { checkPassword } from './routes-public.ts';

const minutes = { type: 'integer', minimum: 0, maximum: 1440 };
const OVERRIDES = {
  type: 'object', additionalProperties: false, properties: {
    look: { enum: GROUPS.map((g) => g.id) }, mode: { enum: ['light', 'dark', 'auto'] }, signIn: { enum: ['picture', 'pin', 'password'] }, addressBar: { type: 'boolean' },
    dailyMinutes: { anyOf: [minutes, { type: 'null' }] }, contentAge: { anyOf: [{ type: 'integer', minimum: 0, maximum: 18 }, { type: 'null' }] },
    hours: { type: 'array', minItems: 7, maxItems: 7, items: { anyOf: [{ type: 'null' }, { type: 'array', minItems: 2, maxItems: 2, items: minutes }] } },
    sectionLimits: { type: 'object', propertyNames: { enum: SECTIONS }, additionalProperties: minutes },
    hiddenSections: { type: 'array', items: { enum: SECTIONS }, uniqueItems: true },
  },
};
interface ProfileBody { nickname: string; avatar: string; birthday: string; groupId: string; overrides: Overrides; secret?: string }
const PROFILE = { type: 'object', required: ['nickname', 'avatar', 'birthday', 'groupId', 'overrides'], additionalProperties: false, properties: {
  nickname: { type: 'string', minLength: 1, maxLength: 24 }, avatar: { enum: AVATARS }, birthday: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }, groupId: { enum: GROUPS.map((g) => g.id) }, overrides: OVERRIDES, secret: { type: 'string', maxLength: 200 } } };
const okProfile = new Ajv({ allErrors: true, allowUnionTypes: true }).compile<ProfileBody>(PROFILE);

export function adminRoutes(ctx: Ctx, sendFile: SendFile) {
  const { app, db, settings, content, library, creations, readBooks, time, live, backups, now } = ctx;
  const profile = (id: string) => { const p = ctx.profile(Number(id)); if (!p) throw Object.assign(new Error('That profile no longer exists.'), { statusCode: 404 }); return p; };
  type Id = { Params: { id: string } };

  // --- kids
  const view = (p: Profile) => {
    const today = dayOf(now()), age = ageOn(p.birthday, today), group = groupById(p.group_id), s = settingsOf(p), fits = groupForAge(age);
    return {
      id: p.id, nickname: p.nickname, avatar: p.avatar, birthday: p.birthday, age, groupId: p.group_id, overrides: JSON.parse(p.overrides) as Overrides, settings: s,
      contentAge: contentAge(p.group_id, s, p.birthday, today), hasSecret: p.secret?.split(':')[0] ?? null,
      // Suggested, never applied: a parent decides.
      suggestedGroup: age > group.max && fits.id !== group.id ? fits.id : null,
      state: ctx.state(p), online: live.online(p.id),
      devices: db.all<{ device_id: number }>('SELECT device_id FROM device_profiles WHERE profile_id = ?', p.id).map((r) => r.device_id),
    };
  };
  app.get('/api/admin/overview', () => ({ paused: ctx.paused(), kids: db.all<Profile>('SELECT * FROM profiles ORDER BY birthday').map(view) }));
  app.get('/api/admin/groups', () => GROUPS);

  const readProfile = async (body: unknown, old: Profile | null) => {
    if (!okProfile(body)) throw new UserError(`Check this: ${okProfile.errors!.map((e) => `${e.instancePath.slice(1) || 'form'} ${e.message}`).slice(0, 2).join('; ')}.`);
    const nickname = body.nickname.trim(), d = new Date(`${body.birthday}T12:00:00Z`), today = dayOf(now());
    if (!nickname) throw new UserError('Give this profile a nickname.');
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== body.birthday || body.birthday > today || ageOn(body.birthday, today) > 25) throw new UserError("That birthday doesn't look right.");
    for (const h of body.overrides.hours ?? []) if (h && h[0] >= h[1]) throw new UserError('Hours must start before they end.');
    const { overrides } = body;
    const how = effective(body.groupId, overrides).signIn;
    let secret = old?.secret ?? null;
    if (body.secret) {
      if (how === 'pin' && !/^\d{4,8}$/.test(body.secret)) throw new UserError('A PIN is 4 to 8 numbers.');
      if (how === 'password' && body.secret.length < 6) throw new UserError('Use at least 6 characters for a kid password.');
      if (how !== 'picture') secret = `${how}:${await hashSecret(body.secret)}`;
    }
    if (how !== 'picture' && secret?.split(':')[0] !== how) throw new UserError(how === 'pin' ? 'Set a PIN for this profile.' : 'Set a password for this profile.');
    return { ...body, nickname, overrides, secret };
  };
  app.post('/api/admin/profiles', async (req) => {
    const b = await readProfile(req.body, null);
    const id = Number(db.run('INSERT INTO profiles (nickname, avatar, birthday, group_id, overrides, secret, created) VALUES (?, ?, ?, ?, ?, ?, ?)', b.nickname, b.avatar, b.birthday, b.groupId, JSON.stringify(b.overrides), b.secret, now()).lastInsertRowid);
    return view(profile(String(id)));
  });
  app.put<Id>('/api/admin/profiles/:id', async (req) => {
    const p = profile(req.params.id), b = await readProfile(req.body, p);
    db.run('UPDATE profiles SET nickname = ?, avatar = ?, birthday = ?, group_id = ?, overrides = ?, secret = ? WHERE id = ?', b.nickname, b.avatar, b.birthday, b.groupId, JSON.stringify(b.overrides), b.secret, p.id);
    if (b.secret !== p.secret) { db.run('DELETE FROM kid_sessions WHERE profile_id = ?', p.id); live.drop((c) => c.profileId === p.id, 'signedout'); }
    ctx.refresh(p.id); ctx.push(p.id);
    return view(profile(req.params.id));
  });
  app.get<Id & { Querystring: { group: string } }>('/api/admin/profiles/:id/move', (req) => {
    const p = profile(req.params.id); if (!GROUPS.some((g) => g.id === req.query.group)) throw new UserError('Pick an age group.');
    return previewMove(p.group_id, req.query.group, JSON.parse(p.overrides));
  });
  app.delete<Id>('/api/admin/profiles/:id', (req) => { const p = profile(req.params.id); live.drop((c) => c.profileId === p.id, 'signedout'); db.run('DELETE FROM profiles WHERE id = ?', p.id); creations.forget(p.id); return { ok: true }; });
  app.get<Id>('/api/admin/profiles/:id/export', (req, reply) => {
    const { secret: _, ...p } = profile(req.params.id), all = (t: string) => db.all(`SELECT * FROM ${t} WHERE profile_id = ?`, p.id);
    return reply.header('content-disposition', `attachment; filename="famnet-profile-${p.id}.json"`).send({ profile: { ...p, overrides: JSON.parse(p.overrides) }, screenTime: all('usage'), extraTime: all('bonus'), recentlyOpened: all('opens'), favorites: all('favorites'), creations: all('creations'), saves: all('saves') });
  });

  // --- time, right now
  app.post<Id & { Body: { minutes: number } }>('/api/admin/profiles/:id/add-time', { schema: { body: { type: 'object', required: ['minutes'], properties: { minutes: { type: 'integer', minimum: 1, maximum: 600 } } } } }, (req) => {
    const p = profile(req.params.id); time.add(p, req.body.minutes, now()); ctx.push(p.id); return view(profile(req.params.id));
  });
  app.post<Id>('/api/admin/profiles/:id/end', (req) => { const p = profile(req.params.id); db.run('UPDATE profiles SET ended_day = ?, open_until = NULL WHERE id = ?', dayOf(now()), p.id); ctx.push(p.id); return view(profile(req.params.id)); });
  app.post<{ Body: { paused: boolean } }>('/api/admin/pause', { schema: { body: { type: 'object', required: ['paused'], properties: { paused: { type: 'boolean' } } } } }, (req) => { settings.putRaw('paused', String(req.body.paused)); ctx.push(); return { paused: ctx.paused() }; });

  // --- devices
  const setProfiles = (id: number, ids: number[]) => db.tx(() => {
    db.run('DELETE FROM device_profiles WHERE device_id = ?', id);
    for (const p of ids) db.run('INSERT OR IGNORE INTO device_profiles SELECT ?, id FROM profiles WHERE id = ?', id, p);
    db.run('DELETE FROM kid_sessions WHERE device_id = ? AND profile_id NOT IN (SELECT profile_id FROM device_profiles WHERE device_id = ?)', id, id);
  });
  const deviceBody = { schema: { body: { type: 'object', required: ['name', 'profileIds'], additionalProperties: false, properties: { name: { type: 'string', minLength: 1, maxLength: 40 }, profileIds: { type: 'array', maxItems: 50, items: { type: 'integer' } }, options: { type: 'object', additionalProperties: false, properties: { startup: { type: 'boolean' }, fullscreen: { type: 'boolean' }, locked: { type: 'boolean' } } } } } } };
  app.get('/api/admin/devices', () => db.all<{ id: number; name: string; kind: string; created: number; last_seen: number | null; options: string; client: string | null }>('SELECT id, name, kind, created, last_seen, options, client FROM devices WHERE revoked IS NULL ORDER BY last_seen DESC')
    .map((d) => ({ ...d, options: cleanOptions(JSON.parse(d.options)), appVersion: d.client?.split(' ')[0] ?? null, client: undefined, profileIds: db.all<{ profile_id: number }>('SELECT profile_id FROM device_profiles WHERE device_id = ?', d.id).map((r) => r.profile_id) })));
  app.post<{ Body: { name: string; profileIds: number[] } }>('/api/admin/devices/code', deviceBody, async (req) => {
    const code = shortCode(), expires = now() + 600_000, url = `${originOf(req, settings)}/enroll#${code}`;
    db.run('INSERT INTO enroll_codes VALUES (?, ?, ?, ?)', sha(cleanCode(code)), req.body.name.trim(), JSON.stringify(req.body.profileIds), expires);
    return { code: `${code.slice(0, 4)}-${code.slice(4)}`, expires, url, qr: await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }) };
  });
  app.put<Id & { Body: { name: string; profileIds: number[]; options?: Partial<DeviceOptions> } }>('/api/admin/devices/:id', deviceBody, (req) => { db.run('UPDATE devices SET name = ? WHERE id = ?', req.body.name.trim(), Number(req.params.id)); if (req.body.options) db.run('UPDATE devices SET options = ? WHERE id = ?', JSON.stringify(cleanOptions(req.body.options)), Number(req.params.id)); setProfiles(Number(req.params.id), req.body.profileIds); return { ok: true }; });
  app.delete<Id>('/api/admin/devices/:id', (req) => {
    const id = Number(req.params.id);
    db.tx(() => { db.run('UPDATE devices SET revoked = ? WHERE id = ?', now(), id); db.run('DELETE FROM kid_sessions WHERE device_id = ?', id); });
    live.drop((c) => c.deviceId === id, 'revoked'); return { ok: true };
  });

  // --- the laptop app
  app.get<{ Params: { name: string } }>('/api/admin/app/package/:name', (req, reply) => sendPackage(reply, REPO, VERSION, req.params.name, settings.get('githubToken')));
  app.get('/api/admin/app', () => ({ pinSet: !!settings.raw('appPin'), version: VERSION, files: APP_FILES ? Object.keys(APP_FILES).map((name) => ({ name, url: `/api/admin/app/package/${name}` })) : null, releases: `https://github.com/${REPO}/releases/latest` }));
  app.put<{ Body: { pin: string } }>('/api/admin/app/pin', { schema: { body: { type: 'object', required: ['pin'], additionalProperties: false, properties: { pin: { type: 'string', maxLength: 20 } } } } }, async (req) => {
    if (!/^\d{6,12}$/.test(req.body.pin)) throw new UserError('Use 6 to 12 numbers.');
    if (/^(\d)\1+$/.test(req.body.pin) || '01234567890123456789'.includes(req.body.pin) || '98765432109876543210'.includes(req.body.pin)) throw new UserError('That one is too easy to guess.');
    settings.putRaw('appPin', await hashSecret(req.body.pin)); return { ok: true };
  });

  // --- books
  app.get('/api/admin/library', () => ({ available: library.available, books: library.books.map((b) => ({ id: b.id, title: b.title, description: b.description, file: b.file, size: b.size, date: b.date, articles: b.articles, older: b.older.length, checked: library.checked(b) })), problems: library.problems, download: library.download }));
  app.get<{ Querystring: { q?: string } }>('/api/admin/library/catalog', (req) => library.catalog(String(req.query.q ?? '').trim().slice(0, 80)));
  app.post<{ Body: { key: string } }>('/api/admin/library/download', { schema: { body: { type: 'object', required: ['key'], properties: { key: { type: 'string', maxLength: 200 } } } } }, async (req) => {
    if (!library.available) throw new UserError('This FamNet was started without the Kiwix reader, so it cannot open books.');
    await library.fetch(req.body.key, () => { content.scan(); ctx.refresh(); }); return { ok: true };
  });
  app.delete('/api/admin/library/download', () => { library.cancel(); return { ok: true }; });
  app.get<Id>('/api/admin/library/icon/:id', (req, reply) => { const b = library.get(req.params.id); return b?.icon ? reply.type('image/png').send(b.icon) : reply.code(404).send({ error: 'Not found.' }); });

  // --- content
  app.get('/api/admin/content', () => content.all());
  app.post('/api/admin/content/scan', async () => { await readBooks(); return content.all(); });
  app.post('/api/admin/content/upload', { bodyLimit: 8 * 2 ** 30 }, async (req) => {
    const max = settings.get('maxUploadMb') * 2 ** 20, f = await req.file({ limits: { fileSize: max } }), tmp = content.tmpFile();
    if (!f) throw new UserError('Choose a zip file.');
    try {
      await pipeline(f.file, fs.createWriteStream(tmp));
      if (f.file.truncated) throw new UserError(`That file is over the ${settings.get('maxUploadMb')} MB limit.`);
      const r = await content.importZip(tmp, max * 4); ctx.refresh(); return r;
    } finally { fs.rmSync(tmp, { force: true }); }
  });
  app.put<Id & { Body: { approved?: boolean; hidden?: boolean; overrides?: ContentOverrides; rules?: Record<string, 'allow' | 'deny' | null> } }>('/api/admin/content/:id', { schema: { body: { type: 'object', additionalProperties: false, properties: {
    approved: { type: 'boolean' }, hidden: { type: 'boolean' },
    overrides: { type: 'object', additionalProperties: false, properties: { title: { type: 'string', minLength: 1, maxLength: 80 }, section: { enum: SECTIONS.slice(0, 6) }, ages: { type: 'object', required: ['min', 'max'], additionalProperties: false, properties: { min: { type: 'integer', minimum: 0, maximum: 99 }, max: { type: 'integer', minimum: 0, maximum: 99 } } } } },
    rules: { type: 'object', propertyNames: { pattern: '^\\d+$' }, additionalProperties: { enum: ['allow', 'deny', null] } } } } } }, (req) => {
    const id = req.params.id, { approved, hidden, overrides, rules } = req.body;
    if (!content.get(id)) throw new UserError('That item is missing or has a problem.');
    if (overrides?.ages && overrides.ages.min > overrides.ages.max) throw new UserError('The youngest age is higher than the oldest age.');
    if (approved !== undefined) db.run('UPDATE content SET approved = ? WHERE id = ?', Number(approved), id);
    if (hidden !== undefined) db.run('UPDATE content SET hidden = ? WHERE id = ?', Number(hidden), id);
    if (overrides) db.run('UPDATE content SET overrides = ? WHERE id = ?', JSON.stringify(overrides), id);
    for (const [pid, rule] of Object.entries(rules ?? {})) {
      db.run('DELETE FROM content_rules WHERE profile_id = ? AND content_id = ?', Number(pid), id);
      if (rule) db.run('INSERT INTO content_rules SELECT id, ?, ? FROM profiles WHERE id = ?', id, rule, Number(pid));
    }
    ctx.refresh(); return { ok: true };
  });
  app.delete<Id>('/api/admin/content/:id', async (req) => { if (content.sourceOf(req.params.id) === 'zim') { await library.remove(req.params.id); db.run('DELETE FROM content WHERE id = ?', req.params.id); content.scan(); } else content.remove(req.params.id); ctx.refresh(); return { ok: true }; });
  app.get<Id>('/api/admin/content/:id/preview', (req) => { const i = content.get(req.params.id); if (!i) throw new UserError('That item is missing or has a problem.'); return { base: ctx.link('p', req.parent!.session, i.id), entry: i.entry, title: i.title, size: i.size ?? null, thumb: i.thumb ?? null }; });

  // --- settings, accounts, backups
  app.get('/api/admin/settings', (req) => {
    const w = whereFrom(req, settings);
    return { settings: settings.describe(), here: { ip: w.ip, local: w.local, untrustedProxy: w.untrustedProxy, origin: originOf(req, settings) }, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, time: now() };
  });
  app.put<{ Body: Record<string, unknown> }>('/api/admin/settings', (req) => {
    const b = { ...req.body };
    if (typeof b.publicUrl === 'string' && b.publicUrl) { try { b.publicUrl = new URL(b.publicUrl).origin; } catch { throw new UserError('The address should look like https://famnet.example.com.'); } }
    // Someone signed in from outside would lock themselves out.
    if (b.adminRemote === false && !whereFrom(req, settings).local) throw new UserError('You are outside the home network right now, so this would lock you out. Change it from home.');
    try { db.tx(() => { for (const [k, v] of Object.entries(b)) settings.set(k, v); }); } catch (e) { throw new UserError((e as Error).message); }
    return { settings: settings.describe() };
  });
  app.get('/api/admin/account', (req) => ({
    username: req.parent!.username, id: req.parent!.id,
    linked: !!db.get('SELECT 1 FROM parents WHERE id = ? AND oidc_sub IS NOT NULL', req.parent!.id),
    passkeys: db.all('SELECT id, name, created FROM passkeys WHERE parent_id = ?', req.parent!.id),
    parents: db.all('SELECT id, username, created FROM parents ORDER BY id'),
  }));
  app.delete<Id>('/api/admin/passkeys/:id', (req) => { db.run('DELETE FROM passkeys WHERE id = ? AND parent_id = ?', req.params.id, req.parent!.id); return { ok: true }; });
  app.delete('/api/admin/oidc-link', (req) => { db.run('UPDATE parents SET oidc_sub = NULL WHERE id = ?', req.parent!.id); return { ok: true }; });
  app.post<{ Body: { username: string; password: string } }>('/api/admin/parents', { schema: { body: { type: 'object', required: ['username', 'password'], properties: { username: { type: 'string', minLength: 1, maxLength: 40 }, password: { type: 'string', maxLength: 200 } } } } }, async (req) => {
    const name = req.body.username.trim(), pw = await hashSecret(checkPassword(req.body.password));
    if (!name || db.get('SELECT 1 FROM parents WHERE username = ?', name)) throw new UserError('That username is taken.');
    db.run('INSERT INTO parents (username, password, created) VALUES (?, ?, ?)', name, pw, now()); return { ok: true };
  });
  app.delete<Id>('/api/admin/parents/:id', (req) => { if (Number(req.params.id) === req.parent!.id) throw new UserError("You can't remove the account you are using."); db.run('DELETE FROM parents WHERE id = ?', Number(req.params.id)); return { ok: true }; });
  app.put<{ Body: { password: string } }>('/api/admin/account/password', { schema: { body: { type: 'object', required: ['password'], properties: { password: { type: 'string', maxLength: 200 } } } } }, async (req) => {
    const pw = await hashSecret(checkPassword(req.body.password));
    db.run('UPDATE parents SET password = ? WHERE id = ?', pw, req.parent!.id);
    db.run('DELETE FROM parent_sessions WHERE parent_id = ? AND id <> ?', req.parent!.id, req.parent!.session); return { ok: true };
  });

  app.get('/api/admin/backups', () => backups.list());
  app.post('/api/admin/backups', () => { backups.make(`${dayOf(now())}-manual-${token().slice(0, 6).replace(/\W/g, 'x')}`); return backups.list(); });
  app.get<{ Params: { name: string } }>('/api/admin/backups/:name', (req, reply) => { backups.file(req.params.name); reply.header('content-disposition', `attachment; filename="${req.params.name}"`); return sendFile(req, reply, backups.dir, req.params.name); });
  const afterRestore = async () => { live.drop(() => true, 'signedout'); await readBooks(); return { ok: true }; };
  app.post<{ Params: { name: string } }>('/api/admin/backups/:name/restore', (req) => { backups.restore(backups.file(req.params.name)); return afterRestore(); });
  app.post('/api/admin/backups/upload', { bodyLimit: 2 ** 31 }, async (req) => {
    const f = await req.file({ limits: { fileSize: 2 ** 31 } }), tmp = content.tmpFile(); if (!f) throw new UserError('Choose a backup file.');
    try { await pipeline(f.file, fs.createWriteStream(tmp)); if (f.file.truncated) throw new UserError('That file is too big.'); backups.restore(tmp); } finally { fs.rmSync(tmp, { force: true }); }
    return afterRestore();
  });

  // --- version. Contacts GitHub only when a parent presses the button or turns on the daily check.
  let latest: { at: number; version: string | null; notes: string } | null = null;
  const check = async () => {
    const t = settings.get('githubToken');
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'famnet', ...(t ? { authorization: `Bearer ${t}` } : {}) }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!r) throw new UserError("GitHub didn't answer. Try again later.");
    if (r.status === 403 || r.status === 429) throw new UserError('GitHub is limiting requests right now. Try again in an hour.');
    if (r.status !== 200 && r.status !== 404) throw new UserError(`GitHub answered with an error (${r.status}).`);
    const j = r.status === 200 ? await r.json() as { tag_name: string; body: string } : null;
    return (latest = { at: now(), version: j?.tag_name.replace(/^v/, '') ?? null, notes: j?.body ?? '' });
  };
  const newer = (a: string, b: string) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]; };
  app.get('/api/admin/version', async () => {
    if (settings.get('updateCheck') && (!latest || latest.at < now() - 864e5)) await check().catch(() => { latest = { at: now(), version: null, notes: '' }; });
    return { version: VERSION, changelog: await fs.promises.readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8').catch(() => ''), latest, update: !!latest?.version && newer(latest.version, VERSION) };
  });
  app.post('/api/admin/version/check', async () => { const l = await check(); return { latest: l, update: !!l.version && newer(l.version, VERSION) }; });
}
