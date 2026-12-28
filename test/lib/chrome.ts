import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type BrowserContextOptions, type Page } from 'playwright-core';
import { PASSWORD, START } from './harness.ts';
import { createApp } from '../../server/app.ts';

/** The real app on a real port with the built pages, and a real Chrome. The clock can be moved forward. */
export async function world(o: BrowserContextOptions = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'famnet-e2e-')), t0 = Date.now(), clock = { skip: 0 };
  const { app, ctx } = await createApp({ data, env: {}, quiet: true, now: () => START + (Date.now() - t0) + clock.skip });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const base = `http://localhost:${(app.server.address() as { port: number }).port}`;
  const bundled = '/opt/pw-browsers/chromium';
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : fs.existsSync(bundled) ? { executablePath: bundled } : { channel: 'chrome' });
  const problems: string[] = [];
  const open = async (extra: BrowserContextOptions = {}): Promise<Page> => {
    const c = await browser.newContext({ baseURL: base, viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', timezoneId: 'America/Chicago', ...o, ...extra }); c.setDefaultTimeout(5000);
    const p = await c.newPage();
    p.on('pageerror', (e) => problems.push(`${p.url()}: ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error' && /Content Security|Refused/i.test(m.text())) problems.push(m.text()); });
    // Nothing FamNet shows may reach another host.
    p.on('request', (r) => { if (!/^(data|blob):/.test(r.url()) && new URL(r.url()).hostname !== 'localhost') problems.push(`outside request: ${r.url()}`); });
    return p;
  };
  const setup = async (p: Page) => {
    await p.goto('/'); await p.getByLabel('Setup code').fill(ctx.setupCode()); await p.getByLabel('Username').fill('Parent');
    for (const f of await p.locator('input[type=password]').all()) await f.fill(PASSWORD); await p.getByRole('button', { name: 'Create account' }).click(); await p.getByRole('heading', { name: 'Overview' }).waitFor();
  };
  return { ctx, base, clock, open, setup, problems, stop: async () => { await browser.close(); await app.close(); fs.rmSync(data, { recursive: true, force: true }); } };
}
