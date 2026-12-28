import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.SHOTS_DIR, B = 'http://famnet.test:4100';
const kids = ['server.js', 'trap.js'].map((f) => spawn('node', [f], { stdio: 'inherit' }));
await new Promise((r) => setTimeout(r, 700));
const b = await chromium.launch({ args: ['--host-resolver-rules=MAP * 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext(); const pg = await ctx.newPage();
pg.on('console', (m) => process.env.V && console.log('  [console]', m.text().slice(0, 300)));
const inner = () => pg.frames().find((f) => f.url().includes('/c/'));
const wait = (ms) => pg.waitForTimeout(ms);
const res = []; const ok = (n, c, d = '') => { res.push(c); console.log(c ? 'PASS' : 'FAIL', n, d); };
const only = process.argv[2]; const run = async (n, f) => { if (!only || only === n) try { await f(); } catch (e) { ok(n, false, e.message.slice(0, 300)); } };

await run('html5', async () => {
  const seen = [];
  for (let i = 0; i < 2; i++) { await pg.goto(B + '/site/html5/'); await wait(1200); seen.push(await inner().textContent('#out')); }
  ok('html5 runs; SDK save and localStorage shim persist', seen[1] === '{"score":2,"plays":"2","big":"rejected"}', seen[1]);
});
await run('history', async () => {
  const at = async (t) => { await wait(700); const f = inner(); const got = f ? await f.textContent('#t').catch(() => '?') : 'home'; return got === t ? true : got; };
  const steps = [];
  const step = async (n, t) => { const g = await at(t); steps.push(g === true ? `${n}:ok` : `${n}:WANTED ${t} GOT ${g}`); };
  await pg.goto(B + '/'); await pg.click('a[href="/site/site/"]'); await step('open', 'page-index');
  await inner().click('#n'); await step('link', 'page-two'); await inner().click('#n'); await step('link', 'page-three');
  await pg.click('#back'); await step('back', 'page-two'); await pg.click('#re'); await step('refresh', 'page-two');
  await pg.click('#back'); await step('back', 'page-index'); await pg.click('#back'); await step('back', 'home');
  await pg.click('#fwd'); await step('fwd', 'page-index'); await pg.click('#fwd'); await step('fwd', 'page-two');
  await pg.click('#home'); await step('home', 'home'); await pg.click('#back'); await step('back', 'page-two');
  await pg.goto(B + '/'); await pg.click('a[href="/site/site/"]'); await step('open', 'page-index');
  await inner().evaluate(() => { location.href = 'three.html'; }); await step('script-nav', 'page-three'); await pg.click('#back'); await step('native back', 'page-index'); await pg.click('#back'); await step('back', 'home');
  ok('back/forward/refresh', !steps.join().includes('WANTED'), steps.join(' | '));
});
await run('flash', async () => {
  const n = []; for (let i = 0; i < 2; i++) { await pg.goto(B + '/site/flash/'); await wait(9000); n.push(JSON.stringify((await (await fetch(B.replace('famnet.test', '127.0.0.1') + '/__log')).json()).saves['kid1/flash']?.store)); }
  await pg.screenshot({ path: SHOTS + '/flash.png' });
  ok('Ruffle SharedObject: same key, new value on second launch', n[0] && n[0] !== n[1] && Object.keys(JSON.parse(n[0])).join() === Object.keys(JSON.parse(n[1])).join(), n.join(' -> '));
});
await run('director', async () => { await pg.goto(B + '/site/director/'); await wait(12000); await pg.screenshot({ path: SHOTS + '/director.png' }); console.log('see director.png', await inner().evaluate(() => document.body.innerHTML.slice(0, 300))); });
await run('hostile', async () => {
  await pg.goto(B + '/site/hostile/'); await wait(2200); const r = JSON.parse(await inner().textContent('#r')); console.log(r); await wait(3000);
  const hits = await (await fetch('http://127.0.0.1:4999/__hits')).json();
  ok('no outside contact from sandboxed content (plain Chromium, no client filter)', hits.length === 0, hits.join(', '));
  const { log } = await (await fetch('http://127.0.0.1:4100/__log')).json();
  const withCookie = [...new Set(log.filter((l) => l.path.startsWith('/c/') && l.cookie).map((l) => l.path.split('/').slice(4).join('/') || '(frame document)'))];
  ok('cookie only on pages the portal opens in the frame, never on requests content makes', withCookie.every((x) => x === '(frame document)' || x.endsWith('.html')), withCookie.join());
  ok('API refused', /blocked|401/.test(r.api), r.api); ok('portal DOM and cookie unreadable', /blocked/.test(r.parentDom) && !/profile/.test(r.cookie), r.cookie);
  ok('portal not navigated away', pg.url().startsWith(B), pg.url());
  const { base } = await (await fetch('http://127.0.0.1:4100/api/launch?id=site', { headers: { cookie: 'profile=kid1' } })).json();
  const st = async (u) => (await fetch('http://127.0.0.1:4100' + u)).status;
  ok('signature: valid 200, other item 403, tampered 403', (await st(base)) === 200 && (await st(base.replace('/site/', '/html5/'))) === 403 && (await st(base.replace('kid1', 'kid2'))) === 403);
  await pg.goto(B + base); ok('content opened top-level still has opaque origin', (await pg.evaluate(() => self.origin)) === 'null');
});
await b.close(); kids.forEach((k) => k.kill()); process.exit(res.every(Boolean) ? 0 : 1);
