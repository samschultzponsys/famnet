import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { checkSecret } from '../server/crypto.ts';
import { folder, manifest, start } from './lib/harness.ts';

const KIWIX_DIR = path.join(import.meta.dirname, 'lib/fake-kiwix');
const zim = (name: string, date: string, pages: Record<string, string>, icon = '') => JSON.stringify({ attributes: { title: name, name, date, articleCount: 3, ...(icon ? { favicon: icon } : {}) }, pages });
const PNG = (w = 2, h = 2) => { const b = Buffer.alloc(40); Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const pic = (b: Buffer, type = 'png') => `data:image/${type};base64,${b.toString('base64')}`;

test('books follow the same rules as everything else', async (t) => {
  const f = await start({ KIWIX_DIR }); t.after(f.stop); const dir = path.join(f.data, 'zim');
  fs.writeFileSync(path.join(dir, 'vikidia_en_all_maxi_2026-01.zim'), zim('vikidia_en_all', '2026-01-01', { Old: '<p>old</p>' }));
  fs.writeFileSync(path.join(dir, 'vikidia_en_all_maxi_2026-12.zim'), zim('vikidia_en_all', '2026-12-01', { 'Main Page': '<head></head><a href="Volcano">v</a>', Volcano: '<p>lava is hot</p>', 'Category:Rocks': '<p>lava</p>', 'a.css': 'b{}' }, PNG().toString('base64')));
  fs.writeFileSync(path.join(dir, 'broken.zim'), 'oops');
  const parent = await f.setup(); await parent.post('/api/admin/content/scan');
  const lib = (await parent.get('/api/admin/library')).json;
  assert.deepEqual(lib.books.map((b: any) => [b.id, b.file, b.older, b.checked]), [['book-vikidia-en-all', 'vikidia_en_all_maxi_2026-12.zim', 1, true]]); assert.equal(lib.problems[0].file, 'broken.zim');

  const mid = await f.kid(parent, 'Max', '2017-01-05', 'g8', { signIn: 'picture' }), small = await f.kid(parent, 'Pip', '2022-01-05', 'g3'), id = 'book-vikidia-en-all';
  const a = await f.enroll(parent, 'A', [mid]), b = await f.enroll(parent, 'B', [small]);
  await a.post('/api/device/signin', { profileId: mid }); await b.post('/api/device/signin', { profileId: small });
  assert.equal((await a.get('/api/kid/home')).json.items.length, 0, 'a parent approves a book first');
  await parent.put(`/api/admin/content/${id}`, { approved: true });
  assert.equal((await a.get('/api/kid/home')).json.items[0].book, true); assert.equal((await b.get('/api/kid/home')).json.items.length, 0, 'too young');

  const { base } = (await a.post(`/api/kid/launch/${id}`)).json, first = await a.get(base);
  assert.equal(first.status, 302); assert.equal(first.headers.location, `${base}Main%20Page`, 'no reader address leaks out');
  const page = await a.get(`${base}Main%20Page`); assert.match(page.text, /<head><script src="http:\/\/famnet\.test\/c\/.*__famnet\.js">/); assert.match(String(page.headers['content-security-policy']), /sandbox allow-scripts$/);
  assert.equal((await a.get(`${base}a.css`)).text, 'b{}'); assert.equal((await a.get('/api/kid/thumb/' + id)).headers['content-type'], 'image/png');
  for (const u of ['Nope', '..%2fcatalog', '%2e%2e/%2e%2e/catalog', '../../catalog/v2/entries']) { const r = await a.get(base + u); assert.ok(r.status !== 200 || r.text === '<title>portal</title>', u); }
  assert.deepEqual((await a.get('/api/kid/read?q=lava')).json.hits, [{ book: id, bookTitle: 'vikidia_en_all', title: 'Volcano', path: 'Volcano', text: 'lava is hot' }]);
  assert.deepEqual((await b.get('/api/kid/read?q=lava')).json.hits, []); assert.equal((await b.post(`/api/kid/launch/${id}`)).status, 404);
  assert.equal((await f.browser().get(`${base}Volcano`)).status, 200, 'the link itself is the key'); assert.equal((await f.browser().get('/api/kid/read?q=lava')).status, 401);
  await parent.post('/api/admin/pause', { paused: true }); assert.equal((await a.get(`${base}Volcano`)).status, 403);

  await parent.del(`/api/admin/content/${id}`); assert.deepEqual(fs.readdirSync(dir).filter((x) => x.startsWith('vik')), []); assert.equal((await parent.get('/api/admin/library')).json.books.length, 0);
});

test('a book downloads from Kiwix only when asked, checked and resumable', async (t) => {
  const f = await start({ KIWIX_DIR }), real = globalThis.fetch; const asked: string[] = []; t.after(() => { globalThis.fetch = real; return f.stop(); });
  const file = Buffer.from(zim('vikidia_en_all', '2026-12-01', { Home: '<p>hi</p>' })), name = 'vikidia_en_all_maxi_2026-12.zim'; let cut = true, sum = crypto.createHash('sha256').update(file).digest('hex');
  const entry = (u: string) => `<entry><title>Vikidia</title><name>vikidia_en_all</name><flavour>maxi</flavour><dc:issued>2026-12-01T00</dc:issued><link type="application/x-zim" href="${u}" length="${file.length}" /></entry>`;
  globalThis.fetch = (async (u: string, o: any = {}) => {
    u = String(u); asked.push(u); const say = (b: BodyInit, status = 200) => { const r = new Response(b, { status }); Object.defineProperty(r, 'url', { value: u }); return r; };
    if (u.includes('/catalog/')) return say(entry(`https://lb.download.kiwix.org/zim/${name}`) + entry('https://evil.test/a.zim') + entry('http://download.kiwix.org/b.zim') + entry('https://download.kiwix.org/..%2fc.zim'));
    if (u.endsWith('.meta4')) return say(`<hash type="sha-256">${sum}</hash><url priority="1">https://mirror.test/${name}</url>`);
    const from = Number(/bytes=(\d+)/.exec(o.headers?.range ?? '')?.[1] ?? 0);
    if (cut) { cut = false; return say(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(file.subarray(0, 40))); setTimeout(() => c.error(new Error('gone')), 30); } })); }
    return say(new Uint8Array(file.subarray(from)), from ? 206 : 200);
  }) as unknown as typeof fetch;
  const parent = await f.setup(); await parent.get('/api/admin/library'); await parent.get('/api/admin/overview'); assert.equal(asked.length, 0, 'nothing goes out by itself');
  assert.equal((await parent.post('/api/admin/library/download', { key: name })).status, 400);
  const list = (await parent.get('/api/admin/library/catalog')).json; assert.ok(list.length && list.every((e: any) => e.key === name && e.size === file.length && e.have === 'no'), 'other hosts and odd names are dropped');
  const state = async () => (await parent.get('/api/admin/library')).json.download?.state; let s: string | undefined; const settle = async () => { for (let i = 0; i < 100; i++) { s = await state(); if (s === 'done' || s === 'failed') return s; await new Promise((r) => setTimeout(r, 40)); } };
  await parent.post('/api/admin/library/download', { key: name }); assert.equal(await settle(), 'done'); assert.ok(asked.includes(`https://mirror.test/${name}`), 'the mirror carried on after the cut');
  assert.equal(f.ctx.content.get('book-vikidia-en-all')?.approved, false);
  await parent.del('/api/admin/content/book-vikidia-en-all'); sum = 'a'.repeat(64);
  await parent.post('/api/admin/library/download', { key: name }); assert.equal(await settle(), 'failed'); assert.deepEqual(fs.readdirSync(path.join(f.data, 'zim')).filter((x) => x.includes('vik')), [], 'a damaged file is thrown away');
});

test('My Stuff keeps real pictures, for their owner only', async (t) => {
  const f = await start(); t.after(f.stop); folder(f.builtin, manifest('draw', 3, 16, { section: 'studio' })); folder(f.builtin, manifest('big', 9, 16)); f.ctx.content.scan();
  const parent = await f.setup(), one = await f.kid(parent, 'A', '2021-01-01', 'g3'), two = await f.kid(parent, 'B', '2021-01-02', 'g3'), a = await f.enroll(parent, 'A', [one]), b = await f.enroll(parent, 'B', [two]);
  await a.post('/api/device/signin', { profileId: one }); await b.post('/api/device/signin', { profileId: two });
  const save = (x: object) => a.post('/api/kid/creation', { id: 'draw', image: pic(PNG()), ...x }), list = async (k = a) => (await k.get('/api/kid/creations')).json;
  const { id } = (await save({ slot: 'one', title: 'My fish' })).json; assert.equal((await save({ slot: 'one', image: pic(Buffer.from([255, 216, 255, 224, 1]), 'jpeg') })).json.id, id, 'same slot, same piece'); await save({});
  assert.deepEqual((await list()).map((c: any) => [c.title, c.slot, c.from]).sort(), [['Item draw', 'one', 'draw'], ['Item draw', null, 'draw']].sort());
  assert.equal((await a.get(`/api/kid/creations/${id}/image`)).headers['content-type'], 'image/jpeg');
  assert.equal((await b.get(`/api/kid/creations/${id}/image`)).status, 404); assert.equal((await list(b)).length, 0); await b.del(`/api/kid/creations/${id}`); assert.equal((await list()).length, 2);
  for (const image of ['data:image/svg+xml;base64,PHN2Zz4=', pic(Buffer.from('<script>alert(1)</script>')), pic(PNG(99999, 2)), pic(PNG(0, 2)), 'x']) assert.equal((await save({ image })).status, 400, image.slice(0, 40));
  assert.equal((await save({ id: 'big' })).status, 404); assert.equal((await save({ slot: '../x' })).status, 400);
  await a.del(`/api/kid/creations/${id}`); assert.equal((await list()).length, 1); await a.post(`/api/kid/creations/${id}/restore`); assert.equal((await list()).length, 2);
  await a.del(`/api/kid/creations/${id}`); f.ctx.creations.sweep(f.clock.now + 29 * 864e5); const dir = path.join(f.data, 'creations', String(one)); assert.equal(fs.readdirSync(dir).length, 2); f.ctx.creations.sweep(f.clock.now + 31 * 864e5); assert.equal(fs.readdirSync(dir).length, 1);
  await parent.del(`/api/admin/profiles/${one}`); assert.equal(fs.existsSync(dir), false);
});

test('three discoveries a day, allowed ones, the same on every device', async (t) => {
  const f = await start(); t.after(f.stop); for (let i = 0; i < 9; i++) folder(f.builtin, manifest(`i${i}`, 3, 16, { section: ['arcade', 'studio', 'museum'][i % 3] })); folder(f.builtin, manifest('old', 12, 16)); f.ctx.content.scan();
  const parent = await f.setup(), id = await f.kid(parent, 'Max', '2017-01-01', 'g8', { signIn: 'picture' }), a = await f.enroll(parent, 'A', [id]), b = await f.enroll(parent, 'B', [id]); for (const x of [a, b]) await x.post('/api/device/signin', { profileId: id });
  const day = async (k = a): Promise<string[]> => (await k.get('/api/kid/home')).json.discoveries;
  const d1 = await day(); assert.equal(new Set(d1).size, 3); assert.ok(!d1.includes('old')); assert.equal(new Set(d1.map((x) => +x[1] % 3)).size, 3, 'one from each section'); assert.deepEqual(await day(b), d1);
  await a.post(`/api/kid/launch/${d1[0]}`); assert.deepEqual(await day(), d1, 'opening one does not reshuffle');
  f.clock.now += 864e5; const d2 = await day(); f.clock.now += 864e5; const d3 = await day(); assert.equal(new Set([...d1, ...d2, ...d3]).size, 9, 'nothing repeats until everything has had a turn');
  await parent.put(`/api/admin/content/${d3[1]}`, { hidden: true }); const d4 = await day(); assert.equal(d4.length, 3); assert.ok(!d4.includes(d3[1]));
});

test('the laptop app: PIN first, options, and the token it uses', async (t) => {
  const f = await start(); t.after(f.stop); const parent = await f.setup(), id = await f.kid(parent, 'Pip', '2022-01-01', 'g3');
  const code = async () => (await parent.post('/api/admin/devices/code', { name: 'Laptop', profileIds: [id] })).json.code; const c = await code(), join = (x: string) => f.browser().post('/api/public/enroll', { code: x, client: true });
  assert.match((await join(c)).json.error, /parent PIN first/);
  for (const pin of ['1234', '111111', '123456', 'abcdef', '1234567890123']) assert.equal((await parent.put('/api/admin/app/pin', { pin })).status, 400, pin);
  assert.equal((await parent.put('/api/admin/app/pin', { pin: '482913' })).status, 200);
  const { token } = (await join(c)).json, app = f.browser({ 'x-famnet-device': token, 'x-famnet-app': '0.2 linux' }); assert.equal((await join(c)).status, 400, 'a code works once');
  let s = (await app.get('/api/device/app')).json; assert.deepEqual([s.name, s.options, s.sites], ['Laptop', { startup: false, fullscreen: false, locked: false }, []]); assert.ok(await checkSecret('482913', s.pin)); assert.ok(!(await checkSecret('482914', s.pin)));
  const d = (await parent.get('/api/admin/devices')).json[0]; assert.deepEqual([d.kind, d.appVersion], ['client', '0.2']);
  await parent.put(`/api/admin/devices/${d.id}`, { name: 'Laptop', profileIds: [id], options: { startup: true, locked: true } }); s = (await app.get('/api/device/app')).json; assert.deepEqual(s.options, { startup: true, fullscreen: true, locked: true });
  await parent.put(`/api/admin/devices/${d.id}`, { name: 'Den', profileIds: [id] }); assert.equal((await app.get('/api/device/app')).json.options.locked, true, 'renaming keeps the options');
  assert.equal((await app.get('/api/device/profiles')).json.app, true); assert.equal((await f.browser().get('/api/device/app')).status, 401);
  await parent.del(`/api/admin/devices/${d.id}`); assert.equal((await app.get('/api/device/app')).status, 401);
});

test('everything FamNet ships loads, credits itself and stays offline', async (t) => {
  const root = path.resolve(import.meta.dirname, '../content'), kit = fs.readFileSync(path.join(root, '.kit/studio.js'), 'utf8'), seen = new Set<string>();
  for (const id of fs.readdirSync(root).filter((x) => !x.startsWith('.'))) {
    const dir = path.join(root, id), m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')), html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    assert.equal(m.id, id); assert.ok(m.license && m.source, `${id} says where it is from`); assert.ok(!seen.has(m.address), `${m.address} is used once`); seen.add(m.address);
    assert.ok(fs.existsSync(path.join(dir, m.thumb)), `${id} has a picture`); assert.doesNotMatch(html.replaceAll('http://www.w3.org/', ''), /https?:\/\//, `${id} asks for nothing outside`);
    if (fs.existsSync(path.join(dir, 'studio.js'))) assert.equal(fs.readFileSync(path.join(dir, 'studio.js'), 'utf8'), kit, `${id} has the current Studio kit`);
  }
  const f = await start(); t.after(f.stop); fs.cpSync(root, f.builtin, { recursive: true, filter: (p) => !p.includes('.kit') }); f.ctx.content.scan();
  const parent = await f.setup(), all = (await parent.get('/api/admin/content')).json; assert.equal(all.filter((x: any) => x.item).length, seen.size, JSON.stringify(all.filter((x: any) => x.error)));
});
