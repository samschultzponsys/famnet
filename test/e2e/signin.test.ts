import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import Provider from 'oidc-provider';
import { world } from '../lib/chrome.ts';

test('parents can use a passkey', { timeout: 60_000 }, async (t) => {
  const w = await world(); t.after(w.stop); const p = await w.open(); await w.setup(p);
  const cdp = await p.context().newCDPSession(p); await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await p.goto('/admin#/settings'); await p.getByRole('button', { name: 'Add a passkey' }).click(); await p.getByText('Passkey added.').waitFor();
  await p.getByRole('button', { name: /Sign out/ }).first().click(); await p.getByRole('heading', { name: 'Parent sign-in' }).waitFor();
  await p.getByRole('button', { name: 'Use a passkey' }).click(); await p.getByRole('heading', { name: 'Overview' }).waitFor();
  assert.deepEqual(w.problems, []);
});

test('parents can use single sign-on after linking it, and /login still shows the local form', { timeout: 60_000 }, async (t) => {
  const w = await world(); t.after(w.stop); const p = await w.open(); await w.setup(p);
  const make = (issuer: string) => new Provider(issuer, { clients: [{ client_id: 'famnet', client_secret: 'test-secret', redirect_uris: [`${w.base}/api/parent/oidc/callback`] }], cookies: { keys: ['test'] }, pkce: { required: () => true } });
  let handler: (q: any, s: any) => void = () => {}; const srv = (await import('node:http')).createServer((q, s) => handler(q, s)); await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); t.after(() => { srv.closeAllConnections(); srv.close(); });
  const issuer = `http://localhost:${(srv.address() as AddressInfo).port}`; handler = make(issuer).callback();
  const signIn = async (who: string) => { await p.locator('input[name=login]').fill(who); await p.locator('input[name=password]').fill('x'); await p.locator('button[type=submit]').click(); await p.getByRole('button', { name: 'Continue' }).click(); };

  await p.goto('/admin#/settings'); await p.getByLabel('Issuer URL').fill(issuer); await p.getByLabel('Client ID').fill('famnet'); await p.getByLabel('Client secret').fill('test-secret'); await p.getByLabel('Button name').fill('Home SSO'); await p.getByRole('button', { name: 'Save single sign-on' }).click();
  await p.getByRole('link', { name: 'Link your account' }).click(); await signIn('parent-one'); await p.getByText('Linked to your account.').waitFor();
  await p.getByText('Go straight to the provider').click(); await p.getByText('Saved.').waitFor();
  await p.getByRole('button', { name: /Sign out/ }).first().click(); await p.getByRole('heading', { name: 'Parent sign-in' }).waitFor(); // /login never redirects
  await p.goto('/admin'); await p.getByRole('heading', { name: 'Overview' }).waitFor(); // straight to the provider and back

  const q = await w.open(); await q.goto('/login'); await q.getByRole('link', { name: 'Home SSO' }).click();
  await q.locator('input[name=login]').fill('stranger'); await q.locator('input[name=password]').fill('x'); await q.locator('button[type=submit]').click(); await q.getByRole('button', { name: 'Continue' }).click();
  await q.getByText("isn't linked to a parent yet").waitFor(); assert.equal((await q.request.get('/api/admin/overview')).status(), 401);
});
