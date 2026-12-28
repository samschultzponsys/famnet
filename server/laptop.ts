import fs from 'node:fs';

/** What a parent can switch on for each laptop. */
export interface DeviceOptions { startup: boolean; fullscreen: boolean; locked: boolean }
export const cleanOptions = (o: Partial<DeviceOptions>): DeviceOptions => ({ startup: !!o.startup, fullscreen: !!o.fullscreen || !!o.locked, locked: !!o.locked });

export interface AppFile { sha256: string; size: number }
/** The laptop packages released with this server, with checksums. Written by the release workflow, so a laptop never has to ask GitHub what is new. */
export const APP_FILES: Record<string, AppFile> | null = (() => { try { return JSON.parse(fs.readFileSync(new URL('../app-files.json', import.meta.url), 'utf8')); } catch { return null; } })();
export const releaseUrl = (repo: string, version: string, name: string) => `https://github.com/${repo}/releases/download/v${version}/${name}`;

let busy = 0;
/** Opens a laptop package from this version's GitHub release. Runs only when a parent asks for it. With a token saved, it works for a private repo too. */
export async function openPackage(repo: string, version: string, name: string, token: string): Promise<Response> {
  const ua = { 'user-agent': 'famnet' }, auth = { ...ua, authorization: `Bearer ${token}` }, signal = AbortSignal.timeout(20 * 60_000);
  let r: Response | null;
  if (token) {
    const rel = await fetch(`https://api.github.com/repos/${repo}/releases/tags/v${version}`, { headers: { ...auth, accept: 'application/vnd.github+json' }, signal }).catch(() => null);
    const asset = rel?.ok ? ((await rel.json()) as { assets: { id: number; name: string }[] }).assets.find((a) => a.name === name) : undefined;
    r = asset ? await fetch(`https://api.github.com/repos/${repo}/releases/assets/${asset.id}`, { headers: { ...auth, accept: 'application/octet-stream' }, signal }).catch(() => null) : null;
  } else r = await fetch(releaseUrl(repo, version, name), { headers: ua, signal }).catch(() => null);
  if (!r?.ok || !r.body) throw Object.assign(new Error("GitHub didn't send that file. If the repo is private, save a token in Settings first."), { statusCode: 502 });
  return r;
}
/** Two at a time is plenty for a family, and keeps a busy kid from filling the connection. */
export async function sendPackage(reply: import('fastify').FastifyReply, repo: string, version: string, name: string, token: string) {
  const f = APP_FILES && Object.hasOwn(APP_FILES, name) ? APP_FILES[name] : null;
  if (!f) return reply.code(404).send({ error: 'Not found.' });
  if (busy >= 2) return reply.code(429).send({ error: 'Another download is running. Try again in a few minutes.' });
  busy++; let freed = false; const free = () => { if (!freed) { freed = true; busy--; } };
  try {
    const r = await openPackage(repo, version, name, token); reply.raw.once('close', free);
    return reply.header('content-length', f.size).header('content-disposition', `attachment; filename="${name}"`).header('cache-control', 'no-store').type('application/octet-stream').send((await import('node:stream')).Readable.fromWeb(r.body as never));
  } catch (e) { free(); throw e; }
}
