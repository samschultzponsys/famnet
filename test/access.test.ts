import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { folder, manifest, minutes, PASSWORD, start } from './lib/harness.ts';

test('done when: two kids, different content, shared limits, instant revoke, nothing for strangers', async (t) => {
  const f = await start(); t.after(f.stop);
  folder(f.builtin, manifest('little', 3, 7)); folder(f.builtin, manifest('big', 9, 16)); f.ctx.content.scan();
  const parent = await f.setup();
  const small = await f.kid(parent, 'Pip', '2022-01-05', 'g3'), tall = await f.kid(parent, 'Max', '2015-01-05', 'g11', { dailyMinutes: 30 }, '1234');
  const a = await f.enroll(parent, 'Laptop A', [small, tall]), b = await f.enroll(parent, 'Laptop B', [tall]);

  assert.equal((await a.post('/api/device/signin', { profileId: small })).status, 200);
  assert.deepEqual((await a.get('/api/kid/home')).json.items.map((i: any) => i.id), ['little']);
  assert.equal((await a.post('/api/kid/launch/big')).status, 404);
  for (const d of [a, b]) assert.equal((await d.post('/api/device/signin', { profileId: tall, secret: '1234' })).status, 200);
  assert.deepEqual((await b.get('/api/kid/home')).json.items.map((i: any) => i.id), ['big']);

  // Two devices at once: 20 minutes pass, 20 minutes are used.
  const [sa, sb] = [await f.socket(a), await f.socket(b)]; await sa.next(); await sb.next();
  let s; for (let i = 0; i <= 120; i++) { await sa.beat(); s = await sb.beat('big'); if (i < 120) f.clock.now += 10_000; }
  assert.equal(s.used, 1200); assert.equal(s.remaining, 600);
  const { base } = (await b.post('/api/kid/launch/big')).json;
  assert.equal((await b.get(base)).status, 200);
  for (let i = 0; i < 62; i++) { f.clock.now += 10_000; s = await sa.beat(); }
  assert.equal(s.allowed, false); assert.equal(s.reason, 'limit');
  assert.equal((await b.get('/api/kid/home')).json.code, 'time'); assert.equal((await b.get(base)).status, 403);

  // Add time: both devices hear about it at once.
  await parent.post(`/api/admin/profiles/${tall}/add-time`, { minutes: 15 });
  let m; do m = await sb.next(); while (!m.state?.allowed); assert.ok(m.state.remaining >= 14 * 60);
  assert.equal((await b.get(base)).status, 200);

  // Revoke: socket closes, and every kind of route stops, including links already handed out.
  const id = (await parent.get('/api/admin/devices')).json.find((d: any) => d.name === 'Laptop B').id;
  await parent.del(`/api/admin/devices/${id}`);
  assert.equal(await sb.closed, 4001);
  for (const u of ['/api/kid/home', '/api/kid/me', '/api/device/profiles', base, `${base}__famnet.js`]) assert.equal((await b.get(u)).status, 401, u);
  assert.equal((await f.socket(b)).opened, false);
  assert.match((await b.get('/')).text, /enroll/);
  assert.equal((await a.get('/api/kid/home')).status, 200);
});

test('a stranger gets 401 from every kid, device, admin and content route', async (t) => {
  const f = await start(); t.after(f.stop); await f.setup();
  const x = f.browser(), routes = f.app.printRoutes({ commonPrefix: false }); assert.ok(routes.length > 100);
  for (const u of ['/api/device/profiles', '/api/kid/me', '/api/kid/home', '/api/kid/go?q=a', '/api/kid/thumb/x', '/api/kid/load?id=a&key=b', '/api/admin/overview', '/api/admin/content', '/api/admin/settings', '/api/admin/backups', '/api/admin/devices', '/api/admin/version', '/api/admin/made-up']) assert.equal((await x.get(u)).status, 401, u);
  assert.equal((await x.get('/api/unknown')).status, 404);
  assert.equal((await x.get('/c/k.abc.9999999999.zzz/little/')).status, 403);
  assert.equal((await f.socket(x)).opened, false);
  for (const u of ['/', '/arcade', '/site/little/']) assert.match((await x.get(u)).text, /enroll/);
  for (const u of ['/assets/../../famnet.db', '/assets/..%2f..%2ffamnet.db', '/assets/%2e%2e/%2e%2e/famnet.db', '/..%2ffamnet.db']) { const r = await x.get(u); assert.ok(r.status === 404 || r.text === '<title>enroll</title>', `${u}: ${r.text.slice(0, 40)}`); }
});

test('a kid cannot reach Admin, another profile, or content above their age', async (t) => {
  const f = await start(); t.after(f.stop);
  folder(f.builtin, manifest('little', 3, 7, { saves: true })); folder(f.builtin, manifest('big', 9, 16)); f.ctx.content.scan();
  const parent = await f.setup(), one = await f.kid(parent, 'A', '2021-01-01', 'g3'), two = await f.kid(parent, 'B', '2021-01-02', 'g3');
  const k = await f.enroll(parent, 'Tablet', [one]);
  assert.equal((await k.post('/api/device/signin', { profileId: two })).status, 403);
  await k.post('/api/device/signin', { profileId: one });
  for (const [m, u] of [['GET', '/api/admin/overview'], ['POST', '/api/admin/pause'], ['POST', `/api/admin/profiles/${one}/add-time`], ['PUT', '/api/admin/settings'], ['GET', '/api/admin/backups'], ['DELETE', '/api/admin/content/little']] as const) assert.equal((await k.call(m, u, m === 'GET' ? undefined : {})).status, 401, u);
  // A device token or kid cookie in the parent's place does not help.
  k.jar.famnet_parent = k.jar.famnet_kid; assert.equal((await k.get('/api/admin/overview')).status, 401); delete k.jar.famnet_parent;
  for (const u of ['/api/kid/thumb/big', '/api/kid/load?id=big&key=x']) assert.equal((await k.get(u)).status, 404, u);
  assert.equal((await k.post('/api/kid/save', { id: 'big', kind: 'slot', key: 'x', value: '1' })).status, 404);
  const { base } = (await k.post('/api/kid/launch/little')).json;
  assert.equal((await k.get(base.replace('/little/', '/big/'))).status, 403);
  assert.equal((await k.get(base.replace(/^\/c\/k/, '/c/p'))).status, 403);
  // Saves belong to the profile that made them.
  await k.post('/api/kid/save', { id: 'little', kind: 'store', key: 'score', value: '7' });
  assert.match((await k.get(`${base}__famnet.js`)).text, /"score":"7"/);
  await parent.put(`/api/admin/devices/1`, { name: 'Tablet', profileIds: [two] });
  assert.equal((await k.get('/api/kid/me')).status, 401); assert.equal((await k.get(base)).status, 401);
  await k.post('/api/device/signin', { profileId: two });
  const b2 = (await k.post('/api/kid/launch/little')).json.base; assert.doesNotMatch((await k.get(`${b2}__famnet.js`)).text, /"score"/);
});

test('birthdays stay with parents', async (t) => {
  const f = await start(); t.after(f.stop); folder(f.builtin, manifest('little', 3, 7)); f.ctx.content.scan();
  const parent = await f.setup(), id = await f.kid(parent, 'Pip', '2021-03-17', 'g3'), k = await f.enroll(parent, 'T', [id]);
  const seen = [(await k.get('/api/device/profiles')).text]; await k.post('/api/device/signin', { profileId: id });
  const { base } = (await k.post('/api/kid/launch/little')).json;
  for (const u of ['/api/kid/me', '/api/kid/home', base, `${base}__famnet.js`]) seen.push((await k.get(u)).text);
  for (const s of seen) assert.doesNotMatch(s, /2021|birth|"age"/);
});

test('imported content is boxed in', async (t) => {
  const f = await start({ PUBLIC_URL: 'https://famnet.test' }); t.after(f.stop); folder(f.builtin, manifest('little', 3, 7), { '.secret': 'x', 'sub/a.js': '1' }); f.ctx.content.scan();
  const parent = await f.setup(), id = await f.kid(parent, 'Pip', '2021-03-17', 'g3'), k = await f.enroll(parent, 'T', [id]); await k.post('/api/device/signin', { profileId: id });
  const { base } = (await k.post('/api/kid/launch/little')).json, r = await k.get(base), csp = String(r.headers['content-security-policy']);
  assert.match(csp, /sandbox allow-scripts$/); assert.doesNotMatch(csp, /allow-same-origin|'self'/); assert.match(csp, new RegExp(`connect-src https://famnet.test${base.replaceAll('.', '\\.')}`));
  assert.match(r.text, /^<head><script src="https:\/\/famnet\.test\/c\/[^"]+__famnet\.js"><\/script>/);
  assert.equal((await k.get(`${base}sub/a.js`)).text, '1');
  for (const u of ['.secret', '..%2fbig%2findex.html', '%2e%2e/%2e%2e/famnet.db', 'sub', 'nope.js']) { const r = await k.get(base + u); assert.ok(r.status !== 200 || r.text === '<title>portal</title>', `${u}: ${r.text.slice(0, 40)}`); }
  // What sandboxed content could send: an opaque origin, no matter which cookies tag along.
  assert.equal((await k.post('/api/kid/save', { id: 'little', kind: 'slot', key: 'a', value: 'b' }, { headers: { origin: 'null' } })).status, 403);
  assert.equal((await k.post('/api/kid/signout', {}, { headers: { origin: 'https://evil.test' } })).status, 403);
  assert.equal((await f.socket(k, 'null')).opened, false);
});

test('codes work once and expire, guesses are locked out', async (t) => {
  const f = await start(); t.after(f.stop); const parent = await f.setup(), id = await f.kid(parent, 'Max', '2017-01-01', 'g8', {}, '4321');
  const c = (await parent.post('/api/admin/devices/code', { name: 'X', profileIds: [id] })).json; const b = f.browser();
  assert.equal((await b.post('/api/public/enroll', { code: c.code.toLowerCase().replace('-', ' ') })).status, 200);
  assert.equal((await f.browser().post('/api/public/enroll', { code: c.code })).status, 400);
  const old = (await parent.post('/api/admin/devices/code', { name: 'Y', profileIds: [] })).json; f.clock.now += minutes(11);
  assert.equal((await f.browser().post('/api/public/enroll', { code: old.code })).status, 400);
  // Parallel guesses count too.
  const tries = await Promise.all(Array.from({ length: 12 }, (_, i) => b.post('/api/device/signin', { profileId: id, secret: `000${i}` })));
  assert.equal(tries.filter((r) => r.status === 400).length, 5); assert.equal(tries.filter((r) => r.status === 429).length, 7);
  assert.equal((await b.post('/api/device/signin', { profileId: id, secret: '4321' })).status, 429);
  f.clock.now += minutes(2); assert.equal((await b.post('/api/device/signin', { profileId: id, secret: '4321' })).status, 200);
  const x = f.browser(); for (let i = 0; i < 5; i++) assert.equal((await x.post('/api/parent/login', { username: 'Parent', password: 'nope' })).status, 400);
  assert.equal((await x.post('/api/parent/login', { username: 'parent', password: PASSWORD })).status, 429);
});

test('Admin from outside is off by default and cannot be faked', async (t) => {
  const f = await start(); t.after(f.stop); const parent = await f.setup();
  const out = { ip: '203.0.113.9' };
  assert.equal((await parent.get('/api/admin/overview', out)).json.code, 'network');
  assert.equal((await f.browser().post('/api/parent/login', { username: 'Parent', password: PASSWORD }, out)).status, 403);
  // A proxy nobody trusted yet makes everyone look local. That must count as outside.
  const viaProxy = { ip: '172.18.0.2', headers: { 'x-forwarded-for': '192.168.1.5' } };
  assert.equal((await parent.get('/api/admin/overview', viaProxy)).status, 403);
  assert.equal((await parent.put('/api/admin/settings', { trustedProxies: ['172.18.0.0/16'] })).status, 200);
  assert.equal((await parent.get('/api/admin/overview', viaProxy)).status, 200);
  assert.equal((await parent.get('/api/admin/overview', { ip: '172.18.0.2', headers: { 'x-forwarded-for': '192.168.1.5, 203.0.113.9' } })).status, 403);
  assert.equal((await parent.get('/api/admin/overview', { ip: '203.0.113.9', headers: { 'x-forwarded-for': '192.168.1.5' } })).status, 403);
  await parent.put('/api/admin/settings', { adminRemote: true }); assert.equal((await parent.get('/api/admin/overview', out)).status, 200);
  assert.match((await parent.put('/api/admin/settings', { adminRemote: false }, out)).json.error, /lock you out/);
});

test('environment settings win and show as locked', async (t) => {
  const f = await start({ PUBLIC_URL: 'https://famnet.test', ADMIN_REMOTE: 'false', OIDC_CLIENT_SECRET: 'shh' }); t.after(f.stop); const parent = await f.setup();
  const r = await parent.get('/api/admin/settings'); assert.equal(r.json.settings.publicUrl.lockedBy, 'PUBLIC_URL'); assert.equal(r.json.settings.oidcClientSecret.isSet, true); assert.doesNotMatch(r.text, /shh/);
  assert.equal((await parent.put('/api/admin/settings', { publicUrl: 'https://other.test' })).status, 400);
});

test('first run needs the code from the log and happens once', async (t) => {
  const f = await start(); t.after(f.stop); const x = f.browser();
  assert.equal((await x.get('/')).headers.location, '/admin');
  assert.equal((await x.post('/api/public/setup', { code: '00000000', username: 'Evil', password: PASSWORD })).status, 400);
  await f.setup(); assert.equal((await x.post('/api/public/setup', { code: '00000000', username: 'Evil', password: PASSWORD })).status, 400);
  assert.ok(path.isAbsolute(f.data));
});
