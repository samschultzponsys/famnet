import * as oidc from 'openid-client';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import type { FastifyRequest } from 'fastify';
import type { Ctx } from './app.ts';
import { checkSecret, cleanCode, hashSecret, same, sha, token } from './crypto.ts';
import { originOf, proxyNetwork, whereFrom } from './net.ts';
import { UserError } from './content.ts';

/** Short-lived values, such as sign-in challenges. Kept in memory and used once. */
class Once<T> {
  #m = new Map<string, { v: T; until: number }>();
  put(v: T) { for (const [k, x] of this.#m) if (x.until < Date.now()) this.#m.delete(k); const k = token(); this.#m.set(k, { v, until: Date.now() + 300_000 }); if (this.#m.size > 1000) this.#m.delete(this.#m.keys().next().value!); return k; }
  take(k: string | undefined) { const x = k ? this.#m.get(k) : undefined; if (k) this.#m.delete(k); return x && x.until > Date.now() ? x.v : undefined; }
}
export const checkPassword = (p: string) => { if (p.length < 10) throw new UserError('Use a password with at least 10 characters.'); return p; };
const str = (min: number, max: number) => ({ type: 'string', minLength: min, maxLength: max }) as const;
const body = (required: string[], properties: object) => ({ schema: { body: { type: 'object', required, properties, additionalProperties: false } } });

export function publicRoutes(ctx: Ctx) {
  const { app, db, settings, lock, now } = ctx;
  const tooSoon = (keys: string[]) => { const w = Math.max(...keys.map((k) => lock.wait(k, now()))); if (w) throw Object.assign(new Error(`Too many tries. Wait ${w > 90 ? `${Math.ceil(w / 60)} minutes` : `${w} seconds`} and try again.`), { statusCode: 429 }); };

  app.get('/api/public/status', (req) => ({ setupNeeded: ctx.setupNeeded(), device: req.device ? { name: req.device.name } : null }));

  // --- first run
  app.get('/api/public/setup', (req) => {
    if (!ctx.setupNeeded()) throw new UserError('FamNet is already set up.');
    return { proxy: whereFrom(req, settings).untrustedProxy, publicUrlLocked: settings.locked('publicUrl') };
  });
  app.post<{ Body: { code: string; username: string; password: string; publicUrl?: string; trustProxy?: boolean } }>('/api/public/setup',
    body(['code', 'username', 'password'], { code: str(1, 40), username: str(1, 40), password: str(1, 200), publicUrl: str(1, 200), trustProxy: { type: 'boolean' } }), async (req, reply) => {
      if (!ctx.setupNeeded()) throw new UserError('FamNet is already set up.');
      tooSoon(['setup']); lock.begin('setup', now());
      if (!same(req.body.code.replace(/\D/g, ''), ctx.setupCode())) throw new UserError("That setup code doesn't match. It is in the container's log.");
      const password = await hashSecret(checkPassword(req.body.password));
      if (!ctx.setupNeeded()) throw new UserError('FamNet is already set up.');
      const peer = whereFrom(req, settings).untrustedProxy;
      if (req.body.trustProxy && peer && !settings.locked('trustedProxies')) settings.set('trustedProxies', [...settings.get('trustedProxies'), proxyNetwork(peer)]);
      if (req.body.publicUrl && !settings.locked('publicUrl')) settings.set('publicUrl', new URL(req.body.publicUrl).origin);
      const { lastInsertRowid } = db.run('INSERT INTO parents (username, password, created) VALUES (?, ?, ?)', req.body.username.trim(), password, now());
      ctx.clearSetupCode(); lock.clear('setup');
      ctx.startParentSession(req, reply, Number(lastInsertRowid));
      return { ok: true };
    });

  // --- device enrollment
  app.post<{ Body: { code: string; client?: boolean } }>('/api/public/enroll', body(['code'], { code: str(1, 40), client: { type: 'boolean' } }), (req, reply) => {
    const keys = [`enroll:${req.ip}`]; tooSoon(keys); keys.forEach((k) => lock.begin(k, now()));
    const code = sha(cleanCode(req.body.code));
    const row = db.get<{ name: string; profile_ids: string }>('SELECT name, profile_ids FROM enroll_codes WHERE code = ? AND expires > ?', code, now());
    if (!row) throw new UserError("That code didn't work. Codes last 10 minutes and work once.");
    if (req.body.client && !settings.raw('appPin')) { keys.forEach((k) => lock.clear(k)); throw new UserError('Set a parent PIN first: FamNet Admin, Devices, Laptop app. Then use this code again.'); }
    const t = token(), kind = req.body.client ? 'client' : 'browser';
    db.tx(() => {
      db.run('DELETE FROM enroll_codes WHERE code = ? OR expires < ?', code, now());
      const id = db.run('INSERT INTO devices (name, kind, token, created, last_seen) VALUES (?, ?, ?, ?, ?)', row.name, kind, sha(t), now(), now()).lastInsertRowid;
      for (const p of JSON.parse(row.profile_ids) as number[]) db.run('INSERT OR IGNORE INTO device_profiles SELECT ?, id FROM profiles WHERE id = ?', id, p);
    });
    keys.forEach((k) => lock.clear(k));
    if (kind === 'client') return { ok: true, token: t };
    ctx.setCookie(req, reply, 'famnet_device', t, 400 * 86400);
    return { ok: true };
  });

  // --- parent sign-in
  const challenges = new Once<string>();
  const rp = (req: FastifyRequest) => { const origin = originOf(req, settings); return { origin, id: new URL(origin).hostname }; };
  const needParent = (req: FastifyRequest) => { if (!req.parent) throw Object.assign(new Error('Sign in first.'), { statusCode: 401 }); return req.parent; };
  const oidcOn = () => !!(settings.get('oidcIssuer') && settings.get('oidcClientId'));

  app.get('/api/parent/me', (req) => ({
    parent: req.parent && { username: req.parent.username }, setupNeeded: ctx.setupNeeded(),
    oidc: oidcOn() ? { name: settings.get('oidcName'), auto: settings.get('oidcAuto') } : null,
    passkeys: !!db.get('SELECT 1 FROM passkeys'),
  }));
  app.post<{ Body: { username: string; password: string } }>('/api/parent/login', body(['username', 'password'], { username: str(1, 40), password: str(1, 200) }), async (req, reply) => {
    const user = req.body.username.trim(), keys = [`parent:${user.toLowerCase()}`, `parent-ip:${req.ip}`];
    tooSoon(keys); keys.forEach((k) => lock.begin(k, now()));
    const p = db.get<{ id: number; password: string | null }>('SELECT id, password FROM parents WHERE username = ?', user);
    if (!(await checkSecret(req.body.password, p?.password ?? null)) || !p) throw new UserError("That username and password don't match.");
    keys.forEach((k) => lock.clear(k));
    ctx.startParentSession(req, reply, p.id);
    return { ok: true };
  });
  app.post('/api/parent/logout', (req, reply) => {
    if (req.parent) db.run('DELETE FROM parent_sessions WHERE id = ?', req.parent.session);
    reply.clearCookie('famnet_parent', { path: '/' }); return { ok: true };
  });

  // --- passkeys
  app.post('/api/parent/passkey/login-options', async (req, reply) => {
    const options = await generateAuthenticationOptions({ rpID: rp(req).id, userVerification: 'required' });
    ctx.setCookie(req, reply, 'famnet_challenge', challenges.put(options.challenge), 300); return options;
  });
  app.post<{ Body: { id: string } }>('/api/parent/passkey/login', async (req, reply) => {
    const expectedChallenge = challenges.take(req.cookies.famnet_challenge);
    const k = db.get<{ id: string; parent_id: number; public_key: Uint8Array<ArrayBuffer>; counter: number }>('SELECT * FROM passkeys WHERE id = ?', String(req.body?.id ?? ''));
    if (!expectedChallenge || !k) throw new UserError("That passkey didn't work here.");
    const v = await verifyAuthenticationResponse({ response: req.body as never, expectedChallenge, expectedOrigin: rp(req).origin, expectedRPID: rp(req).id, credential: { id: k.id, publicKey: new Uint8Array(k.public_key), counter: k.counter } }).catch(() => null);
    if (!v?.verified) throw new UserError("That passkey didn't work here.");
    db.run('UPDATE passkeys SET counter = ? WHERE id = ?', v.authenticationInfo.newCounter, k.id);
    ctx.startParentSession(req, reply, k.parent_id);
    return { ok: true };
  });
  app.post('/api/parent/passkey/add-options', async (req, reply) => {
    const p = needParent(req);
    const options = await generateRegistrationOptions({
      rpName: 'FamNet', rpID: rp(req).id, userName: p.username, userID: new TextEncoder().encode(`parent-${p.id}`), attestationType: 'none',
      excludeCredentials: db.all<{ id: string }>('SELECT id FROM passkeys WHERE parent_id = ?', p.id),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    ctx.setCookie(req, reply, 'famnet_challenge', challenges.put(options.challenge), 300); return options;
  });
  app.post<{ Body: { name: string; response: never } }>('/api/parent/passkey/add', async (req) => {
    const p = needParent(req), expectedChallenge = challenges.take(req.cookies.famnet_challenge);
    if (!expectedChallenge) throw new UserError('That took too long. Try again.');
    const v = await verifyRegistrationResponse({ response: req.body.response, expectedChallenge, expectedOrigin: rp(req).origin, expectedRPID: rp(req).id }).catch(() => null);
    if (!v?.verified) throw new UserError("That passkey couldn't be added.");
    const c = v.registrationInfo.credential;
    db.run('INSERT INTO passkeys VALUES (?, ?, ?, ?, ?, ?, ?)', c.id, p.id, c.publicKey, c.counter, JSON.stringify(c.transports ?? []), String(req.body.name || 'Passkey').slice(0, 40), now());
    return { ok: true };
  });

  // --- OIDC. A parent links their account while signed in; nobody gets in just by having an account at the provider.
  const flows = new Once<{ verifier: string; state: string; nonce: string; link: number | null }>();
  let cached: { key: string; config: oidc.Configuration } | null = null;
  const provider = async () => {
    const [issuer, id, secret] = [settings.get('oidcIssuer'), settings.get('oidcClientId'), settings.get('oidcClientSecret')], k = JSON.stringify([issuer, id, secret]);
    if (cached?.key !== k) {
      // Plain http is only sensible for a provider on the home network, and a parent has to type it in.
      const execute = issuer.startsWith('http:') ? [oidc.allowInsecureRequests] : [];
      cached = { key: k, config: await oidc.discovery(new URL(issuer), id, secret || undefined, secret ? undefined : oidc.None(), { execute, timeout: 10 }) };
    }
    return cached.config;
  };
  const back = (req: FastifyRequest) => `${originOf(req, settings)}/api/parent/oidc/callback`;
  app.get<{ Querystring: { link?: string } }>('/api/parent/oidc/start', async (req, reply) => {
    if (!oidcOn()) throw new UserError('Single sign-on is not set up.');
    const link = req.query.link ? needParent(req).id : null;
    const f = { verifier: oidc.randomPKCECodeVerifier(), state: oidc.randomState(), nonce: oidc.randomNonce(), link };
    try {
      const url = oidc.buildAuthorizationUrl(await provider(), { redirect_uri: back(req), scope: 'openid', code_challenge: await oidc.calculatePKCECodeChallenge(f.verifier), code_challenge_method: 'S256', state: f.state, nonce: f.nonce });
      ctx.setCookie(req, reply, 'famnet_oidc', flows.put(f), 300, 'lax'); // lax: the provider sends the browser back from another site
      return reply.redirect(url.href);
    } catch (e) { req.log.warn({ message: (e as Error).message }, 'oidc start failed'); return reply.redirect('/login?problem=oidc'); }
  });
  app.get('/api/parent/oidc/callback', async (req, reply) => {
    const f = flows.take(req.cookies.famnet_oidc); reply.clearCookie('famnet_oidc', { path: '/' });
    if (!f) return reply.redirect('/login?problem=oidc');
    let sub: string | undefined;
    try {
      const here = new URL(back(req)); here.search = new URL(req.url, here).search;
      sub = (await oidc.authorizationCodeGrant(await provider(), here, { pkceCodeVerifier: f.verifier, expectedState: f.state, expectedNonce: f.nonce, idTokenExpected: true })).claims()?.sub;
    } catch (e) { req.log.warn({ message: (e as Error).message }, 'oidc callback failed'); }
    if (!sub) return reply.redirect('/login?problem=oidc');
    const id = `${settings.get('oidcIssuer')}|${sub}`;
    if (f.link !== null) {
      if (db.get('SELECT 1 FROM parents WHERE oidc_sub = ? AND id <> ?', id, f.link)) return reply.redirect('/admin#/settings?problem=linked');
      db.run('UPDATE parents SET oidc_sub = ? WHERE id = ?', id, f.link); return reply.redirect('/admin#/settings');
    }
    const p = db.get<{ id: number }>('SELECT id FROM parents WHERE oidc_sub = ?', id);
    if (!p) return reply.redirect('/login?problem=unlinked');
    ctx.startParentSession(req, reply, p.id);
    return reply.redirect('/admin');
  });
}
