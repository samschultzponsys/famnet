import test from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { world } from '../lib/chrome.ts';

test('a parent sets up two kids, and everything Phase 1 promises holds in a real browser', { timeout: 120_000 }, async (t) => {
  const w = await world(); t.after(w.stop);
  const admin = await w.open(); await w.setup(admin);

  const addKid = async (name: string, birthday: string, group: string, secret?: string) => {
    await admin.goto('/admin#/kids'); await admin.getByRole('link', { name: 'Add a kid' }).click();
    const d = admin.getByRole('dialog'); await d.getByLabel('Nickname').fill(name); await d.getByLabel('Birthday').fill(birthday);
    assert.equal(await d.locator('.groups [aria-pressed=true] b').textContent(), group, 'the group follows the birthday');
    if (secret) await d.locator('.sec input').fill(secret);
    await d.getByRole('button', { name: 'Add kid' }).click(); await admin.getByRole('heading', { name }).waitFor();
  };
  const y = new Date().getFullYear();
  await addKid('Pip', `${y - 5}-01-01`, '3–5'); await addKid('Max', `${y - 9}-01-01`, '8–10', '2468');

  const enroll = async (name: string, kids: string[], viewport?: { width: number; height: number }) => {
    await admin.goto('/admin#/devices'); await admin.getByRole('button', { name: 'Add a device' }).click();
    const d = admin.getByRole('dialog'); await d.getByLabel('Name').fill(name); for (const k of kids) await d.getByRole('button', { name: k }).click();
    await d.getByRole('button', { name: 'Get a code' }).click(); const code = (await d.locator('strong').textContent())!;
    const p = await w.open(viewport ? { viewport } : {}); await p.goto('/'); await p.getByLabel('Device code').fill(code); await p.getByRole('button', { name: 'Add this device' }).click(); await p.getByRole('heading', { name: "Who's here?" }).waitFor();
    await admin.getByText(`${name} is added.`).waitFor(); return p;
  };
  const a = await enroll('Laptop', ['Pip', 'Max']), b = await enroll('Phone', ['Max'], { width: 390, height: 844 });
  const pin = async (p: Page, digits: string) => { await p.getByRole('button', { name: 'Max' }).click(); for (const c of digits) await p.getByRole('button', { name: c, exact: true }).click(); await p.getByRole('button', { name: 'Go', exact: true }).click(); };
  const titles = (p: Page) => p.locator('.card .title').allTextContents();

  await t.test('each kid sees different content', async () => {
    await a.getByRole('button', { name: 'Pip' }).click(); await a.locator('.card').first().waitFor();
    const pip = await titles(a); assert.ok(pip.includes('Bubble Pop') && pip.includes('Mirror Paint') && !pip.includes('Falling Sand') && !pip.includes('Type Rocket'), String(pip)); assert.equal(await a.getByRole('search').count(), 0, 'no address bar at this age');
    await a.getByRole('button', { name: /Pip, menu/ }).click(); await a.getByRole('button', { name: 'Someone else' }).click();
    await pin(a, '1111'); await a.getByText(/didn't|doesn't|not right|try again/i).first().waitFor();
    await a.getByRole('button', { name: 'Go back' }).click(); await a.waitForTimeout(1200); await pin(a, '2468'); await a.locator('.card').first().waitFor();
    const max = await titles(a); assert.ok(max.includes('Falling Sand') && max.includes('Mirror Paint') && !max.includes('Bubble Pop'), String(max));
  });

  await t.test('the address bar opens .fam names, and saves follow the kid to another device', async () => {
    const bar = a.getByLabel('Search or type an address'); await bar.fill('mirror.fam'); await bar.press('Enter');
    await a.waitForURL('**/site/mirror-paint/'); const f = a.frameLocator('iframe'); await f.locator('canvas').waitFor(); await a.waitForTimeout(500);
    await a.mouse.move(640, 300); await a.mouse.down(); await a.mouse.move(760, 380, { steps: 8 }); await a.mouse.up();
    const count = (p: Page) => p.frames().at(-1)!.evaluate('lines.length'); assert.equal(await count(a), 1);
    await a.waitForTimeout(4500); // the page saves every 4 s
    await pin(b, '2468'); await b.locator('.card').first().waitFor(); await b.getByRole('button', { name: /^Mirror Paint/ }).first().click(); await b.frameLocator('iframe').locator('canvas').waitFor(); await b.waitForTimeout(700); assert.equal(await count(b), 1, 'the picture came along');
    await a.goBack(); await a.locator('.card').first().waitFor(); await a.goForward(); await a.frameLocator('iframe').locator('canvas').waitFor();
    await bar.fill('google.com'); await bar.press('Enter'); await a.getByRole('heading', { name: 'google.com is not on FamNet' }).waitFor();
  });

  await t.test('screen time is one clock for both devices, and night falls on both', async () => {
    const beat = (p: Page) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))), id = 2;
    const used = () => w.ctx.time.usage(id, w.ctx.now()).total; const from = used();
    for (let i = 0; i < 6; i++) { w.clock.skip += 30_000; await beat(a); await beat(b); await a.waitForTimeout(60); }
    const spent = used() - from; assert.ok(spent > 170 && spent < 200, `three minutes on two devices counted as ${spent} s`);
    for (let i = 0; i < 400 && w.ctx.state(w.ctx.profile(id)!).allowed; i++) { w.clock.skip += 39_000; w.ctx.time.beat(id, 'home', w.ctx.now()); }
    await beat(a); await beat(b);
    for (const p of [a, b]) await p.getByRole('heading', { name: "That's it for today" }).waitFor();
    assert.equal(await b.locator('iframe').count(), 0, 'the open page is gone');
    await admin.goto('/admin#/overview'); await admin.getByText('Time used up').waitFor();
    await admin.locator('.kid', { hasText: 'Max' }).getByRole('button', { name: 'Add time' }).click(); await admin.getByRole('button', { name: '+30 min' }).click();
    for (const p of [a, b]) await p.getByRole('heading', { name: "That's it for today" }).waitFor({ state: 'detached' });
  });

  await t.test('a revoked device loses access at once', async () => {
    await b.goto('/'); await b.locator('.card').first().waitFor(); await b.getByRole('button', { name: /^Falling Sand/ }).first().click(); await b.frameLocator('iframe').locator('canvas').waitFor();
    const link = (await b.locator('iframe').getAttribute('src'))!; await admin.goto('/admin#/devices');
    await admin.locator('.dev', { hasText: 'Phone' }).getByRole('button', { name: 'Remove' }).click(); await admin.getByRole('button', { name: 'Remove device' }).click(); const at = Date.now();
    await b.getByLabel('Device code').waitFor(); assert.ok(Date.now() - at < 3000, `took ${Date.now() - at} ms`);
    assert.equal(await b.evaluate((u) => fetch(u).then((r) => r.status), link), 401, 'its content links are dead too');
    await a.locator('.card, iframe, h1').first().waitFor(); assert.equal((await a.request.get('/api/kid/me')).status(), 200, 'the other device keeps working');
  });

  await t.test('an unenrolled browser sees nothing', async () => {
    const p = await w.open();
    for (const u of ['/', '/site/mirror-paint/', '/s/museum']) { await p.goto(u); await p.getByLabel('Device code').waitFor(); assert.equal(await p.getByText(/Mirror Paint|Max|Pip/).count(), 0); }
    for (const u of ['/api/kid/home', '/api/device/profiles', '/api/admin/overview', '/c/x/mirror-paint/index.html']) assert.ok([401, 403, 404].includes((await p.request.get(u)).status()), u);
  });
  assert.deepEqual(w.problems, []);
});
