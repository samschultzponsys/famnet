import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { folder, manifest, start, zip } from './lib/harness.ts';

const form = (buf: Buffer) => ({ body: Buffer.concat([Buffer.from('--x\r\ncontent-disposition: form-data; name="file"; filename="a.zip"\r\ncontent-type: application/zip\r\n\r\n'), buf, Buffer.from('\r\n--x--\r\n')]), o: { headers: { 'content-type': 'multipart/form-data; boundary=x' } } });

test('dropped-in folders wait for approval, broken ones explain themselves', async (t) => {
  const f = await start(); t.after(f.stop); const dir = path.join(f.data, 'content');
  folder(dir, manifest('good', 3, 16)); folder(dir, manifest('extra', 3, 16, { surprise: 1 })); folder(dir, manifest('escape', 3, 16, { entry: '../../famnet.db' })); fs.mkdirSync(path.join(dir, 'empty'));
  fs.mkdirSync(path.join(dir, 'bad')); fs.writeFileSync(path.join(dir, 'bad', 'manifest.json'), '{oops'); fs.symlinkSync('good', path.join(dir, 'linked'));
  const l = folder(dir, manifest('sneaky', 3, 16)); fs.symlinkSync(path.join(f.data, 'famnet.db'), path.join(l, 'db.txt')); fs.renameSync(folder(dir, manifest('right', 3, 16)), path.join(dir, 'wrong'));
  const parent = await f.setup(), id = await f.kid(parent, 'Pip', '2022-01-01', 'g3'), k = await f.enroll(parent, 'T', [id]); await k.post('/api/device/signin', { profileId: id });
  const all = Object.fromEntries((await parent.post('/api/admin/content/scan')).json.map((x: any) => [x.id, x]));
  assert.equal(all.good.error, null); assert.equal(all.good.approved, false);
  assert.match(all.extra.error, /additional properties/); assert.match(all.escape.error, /entry/); assert.match(all.empty.error, /no readable/); assert.match(all.bad.error, /not valid JSON/); assert.match(all.linked.error, /link/); assert.match(all.sneaky.error, /link/); assert.match(all.wrong.error, /must match/);
  assert.equal((await k.get('/api/kid/home')).json.items.length, 0); assert.equal((await k.post('/api/kid/launch/good')).status, 404);
  const pre = (await parent.get('/api/admin/content/good/preview')).json.base; assert.equal((await parent.get(pre)).status, 200);
  await parent.put('/api/admin/content/good', { approved: true }); assert.equal((await k.get('/api/kid/home')).json.items.length, 1);
  // A link added after the scan is still refused when served.
  fs.symlinkSync(path.join(f.data, 'famnet.db'), path.join(dir, 'good', 'later.txt')); assert.equal((await k.get(`${(await k.post('/api/kid/launch/good')).json.base}later.txt`)).status, 404);
  // Parent changes, without touching the folder.
  await parent.put('/api/admin/content/good', { overrides: { ages: { min: 9, max: 16 }, title: 'New' } }); assert.equal((await k.get('/api/kid/home')).json.items.length, 0);
  await parent.put('/api/admin/content/good', { rules: { [id]: 'allow' } }); assert.equal((await k.get('/api/kid/home')).json.items[0].title, 'New');
  await parent.put('/api/admin/content/good', { hidden: true }); assert.equal((await k.get('/api/kid/home')).json.items.length, 0);
});

test('zips: good ones import hidden, hostile ones leave nothing behind', async (t) => {
  const f = await start({ MAX_UPLOAD_MB: '1' }); t.after(f.stop); const parent = await f.setup(), up = async (z: Buffer) => { const x = form(z); return parent.post('/api/admin/content/upload', x.body, x.o); };
  const m = JSON.stringify(manifest('zipped', 3, 9)), page = '<h1>x</h1>';
  assert.deepEqual((await up(await zip({ 'zipped/manifest.json': m, 'zipped/index.html': page }))).json, { id: 'zipped', replaced: false });
  await parent.put('/api/admin/content/zipped', { approved: true });
  assert.equal((await up(await zip({ 'manifest.json': m, 'index.html': page }))).json.replaced, true);
  assert.equal((await parent.get('/api/admin/content')).json[0].approved, false, 'new files need a new look');

  const swap = (z: Buffer, a: string, b: string) => { const s = Buffer.from(z); for (let i = s.indexOf(a); i >= 0; i = s.indexOf(a, i + 1)) s.write(b, i, 'latin1'); return s; };
  const evil = await zip({ 'manifest.json': m.replace('zipped', 'evil'), 'index.html': page, 'xx/yy/zz/evil.txt': 'x' });
  for (const [name, z] of Object.entries({
    traversal: swap(evil, 'xx/yy/zz', '../../..'), absolute: swap(evil, 'xx/yy/zz', '/tmp//zz'), backslash: swap(evil, 'xx/yy/zz', '..\\..\\zz'),
    bomb: await zip({ 'manifest.json': m.replace('zipped', 'evil'), 'index.html': page, 'big.bin': Buffer.alloc(6 * 2 ** 20) }),
    link: await zip({ 'manifest.json': m.replace('zipped', 'evil'), 'index.html': page }, (y) => y.addBuffer(Buffer.from('/etc/passwd'), 'l', { mode: 0o120777 })),
    many: await zip(Object.fromEntries(Array.from({ length: 5001 }, (_, i) => [`f${i}`, '']))), nomanifest: await zip({ 'index.html': page }), notzip: Buffer.from('hello'),
    huge: Buffer.alloc(1.5 * 2 ** 20),
  })) { const r = await up(z); assert.equal(r.status, 400, `${name}: ${r.text}`); }
  assert.deepEqual(fs.readdirSync(path.join(f.data, 'content')), ['zipped']); assert.deepEqual(fs.readdirSync(path.join(f.data, 'tmp')), []); assert.ok(!fs.existsSync(path.join(f.data, 'evil.txt')));
});

test('address bar', async (t) => {
  const f = await start(); t.after(f.stop); folder(f.builtin, manifest('sand', 8, 16, { title: 'Falling Sand', address: 'sand.fam', tags: ['physics'] })); folder(f.builtin, manifest('teen', 14, 16, { address: 'teen.fam', title: 'Teen sand' })); f.ctx.content.scan();
  const parent = await f.setup(), id = await f.kid(parent, 'Max', '2017-01-01', 'g8', {}, '1234'), k = await f.enroll(parent, 'T', [id]); await k.post('/api/device/signin', { profileId: id, secret: '1234' });
  const go = async (q: string) => { const r = (await k.get(`/api/kid/go?q=${encodeURIComponent(q)}`)).json; return [r.kind, r.id ?? r.ids?.join() ?? r.q]; };
  assert.deepEqual(await go('sand.fam'), ['open', 'sand']); assert.deepEqual(await go('https://SAND.fam/x'), ['open', 'sand']); assert.deepEqual(await go('arcade.fam'), ['section', 'arcade']);
  assert.deepEqual(await go('teen.fam'), ['missing', 'teen.fam']); assert.deepEqual(await go('youtube.com'), ['outside', 'youtube.com']); assert.deepEqual(await go('https://youtube.com/watch?v=1'), ['outside', 'youtube.com']);
  assert.deepEqual(await go('sand'), ['results', 'sand']); assert.deepEqual(await go('physics'), ['results', 'sand']); assert.deepEqual(await go('zebra'), ['results', '']);
});

test('backup and restore on a fresh container', async (t) => {
  const f = await start(); t.after(f.stop); folder(f.builtin, manifest('game', 3, 16)); f.ctx.content.scan();
  const parent = await f.setup(), id = await f.kid(parent, 'Pip', '2022-01-01', 'g3'), k = await f.enroll(parent, 'T', [id]); await k.post('/api/device/signin', { profileId: id }); await k.post('/api/kid/save', { id: 'game', kind: 'slot', key: 'a', value: 'keepsake' });
  const name = (await parent.post('/api/admin/backups')).json[0].name, file = path.join(f.data, 'backups', name);
  const g = await start(); t.after(g.stop); folder(g.builtin, manifest('game', 3, 16)); const p2 = await g.setup(), x = form(fs.readFileSync(file));
  const junk = form(Buffer.from('not a database at all')); assert.equal((await p2.post('/api/admin/backups/upload', junk.body, junk.o)).status, 400); assert.equal((await p2.get('/api/admin/overview')).status, 200);
  assert.equal((await p2.post('/api/admin/backups/upload', x.body, x.o)).status, 200);
  const k2 = g.browser(); Object.assign(k2.jar, k.jar);
  assert.equal((await k2.get('/api/kid/me')).json.nickname, 'Pip', 'the enrolled device just keeps working'); assert.equal((await k2.get('/api/kid/load?id=game&key=a')).json.value, 'keepsake');
});
