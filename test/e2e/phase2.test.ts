import test from 'node:test'; import assert from 'node:assert/strict';
import { world } from '../lib/chrome.ts'; import { PASSWORD } from '../lib/harness.ts';

test('a kid makes something, keeps it, finds it again and gets it back', { timeout: 60_000 }, async (t) => {
  const w = await world({ reducedMotion: 'reduce' }); t.after(() => w.stop(t)); const admin = await w.open(), H = { origin: w.base }, post = async (u: string, data: object) => { const r = await admin.request.post(u, { data, headers: H }); assert.ok(r.ok(), `${u} ${await r.text()}`); return r.json(); };
  await post('/api/public/setup', { code: w.ctx.setupCode(), username: 'Parent', password: PASSWORD }); const id = (await post('/api/admin/profiles', { nickname: 'Max', avatar: 'octopus', birthday: '2017-01-01', groupId: 'g8', overrides: { signIn: 'picture', hours: Array(7).fill([0, 1440]) } })).id;
  const p = await w.open(), { code } = await post('/api/admin/devices/code', { name: 'L', profileIds: [id] }); assert.ok((await p.request.post('/api/public/enroll', { data: { code }, headers: H })).ok()); assert.ok((await p.request.post('/api/device/signin', { data: { profileId: id }, headers: H })).ok());
  await p.goto('/'); await p.locator('.today .card').first().waitFor(); assert.equal(await p.locator('.today .card').count(), 3, 'three things to try'); assert.equal(await p.getByRole('link', { name: 'Parents' }).count(), 0, 'only the laptop app has a Parents button');

  await p.goto('/site/doodle-desk/'); const f = p.frameLocator('iframe'), cv = f.locator('canvas').first(); await cv.waitFor(); const b = (await cv.boundingBox())!;
  await p.mouse.move(b.x + 80, b.y + 80); await p.mouse.down(); await p.mouse.move(b.x + 260, b.y + 180, { steps: 6 }); await p.mouse.up(); await f.getByLabel('Keep in My Stuff').click(); await f.getByText("It’s in My Stuff!").or(f.getByText("It's in My Stuff!")).waitFor();
  await p.goto('/stuff'); const art = p.locator('.wall button'); await art.waitFor(); assert.ok(await art.locator('img').evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth > 100)), 'the picture is really there');
  await art.click(); await p.getByRole('button', { name: 'Open and change' }).click(); await p.waitForURL(/doodle-desk\/#art=/);
  const inked = () => cv.evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 600 && d[i + 3] > 200) n++; return n; }); for (let i = 0; i < 40 && (await inked()) < 200; i++) await p.waitForTimeout(100); assert.ok((await inked()) > 200, 'the drawing is back on the paper');

  await p.goto('/stuff'); await art.click(); await p.getByLabel('Take it out of My Stuff').click(); await p.getByText('Press Keep in any Studio tool').waitFor(); await p.getByRole('button', { name: 'Bring it back' }).click(); await art.waitFor();
  assert.deepEqual(w.problems, []);
});
