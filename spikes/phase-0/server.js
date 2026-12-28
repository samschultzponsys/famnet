// Phase 0 spike. Throwaway: no database, no real auth. Zero dependencies.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = +(process.env.PORT || 4100);
const PLAYERS = process.env.PLAYERS_DIR || path.join(here, 'players');
const SAMPLES = process.env.SAMPLES_DIR || path.join(here, 'samples');
const KEY = crypto.randomBytes(32);
const TTL = +(process.env.TTL || 3600);
const saves = new Map(); // "profile/id" -> { store: {}, slots: {} }
const log = [];          // every request, so tests can assert on it

const types = { html: 'text/html; charset=utf-8', js: 'text/javascript', json: 'application/json', wasm: 'application/wasm', wav: 'audio/wav', swf: 'application/x-shockwave-flash', dcr: 'application/x-director', png: 'image/png', css: 'text/css' };
const mac = (s) => crypto.createHmac('sha256', KEY).update(s).digest('base64url').slice(0, 32);
const sign = (profile, id) => { const p = `${profile}.${Math.floor(Date.now() / 1000) + TTL}`; return `${p}.${mac(`${p}/${id}`)}`; };
function verify(sig, id) {
  const [profile, exp, m] = sig.split('.');
  const want = mac(`${profile}.${exp}/${id}`);
  if (!m || m.length !== want.length || !crypto.timingSafeEqual(Buffer.from(m), Buffer.from(want))) return null;
  return +exp > Date.now() / 1000 ? profile : null;
}
const save = (profile, id) => { const k = `${profile}/${id}`; if (!saves.has(k)) saves.set(k, { store: {}, slots: {} }); return saves.get(k); };

function sendFile(res, root, rel, headers = {}, inject) {
  const file = path.resolve(root, '.' + path.posix.normalize('/' + rel));
  if (!file.startsWith(path.resolve(root) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end('not found');
  let body = fs.readFileSync(file);
  if (inject && file.endsWith('.html')) body = inject + body;
  res.writeHead(200, { 'content-type': types[file.split('.').pop()] || 'application/octet-stream', 'x-content-type-options': 'nosniff', ...headers }).end(body);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = decodeURIComponent(url.pathname);
  const origin = `http://${req.headers.host}`;
  const profile = /(?:^|; )profile=(\w+)/.exec(req.headers.cookie || '')?.[1];
  log.push({ path: p, cookie: !!profile, token: !!req.headers['x-famnet-device'], origin: req.headers.origin });

  // --- content: signature in the path is the only credential
  let m = /^\/c\/([^/]+)\/([\w-]+)\/(.*)$/.exec(p);
  if (m) {
    const [, sig, id, rel] = m;
    const who = verify(sig, id);
    if (!who) return res.writeHead(403).end('bad or expired signature');
    const base = `${origin}/c/${sig}/${id}/`;
    // Path-scoped CSP: content may load its own folder and the players, never /api.
    const src = `${base} ${origin}/players/ data: blob:`;
    const headers = {
      'access-control-allow-origin': '*', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
      'content-security-policy': `default-src 'none'; script-src ${src} 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; style-src ${src} 'unsafe-inline'; img-src ${src}; font-src ${src}; media-src ${src}; connect-src ${src}; worker-src ${src}; form-action 'none'; base-uri 'none'; frame-ancestors ${origin}; sandbox allow-scripts`,
    };
    if (rel === '__famnet.js') {
      const state = JSON.stringify(save(who, id).store).replace(/</g, '\\u003c');
      const sdk = fs.readFileSync(path.join(here, 'famnet.js'), 'utf8').replace('/*STATE*/{}', () => state);
      return res.writeHead(200, { ...headers, 'content-type': types.js }).end(sdk);
    }
    if (rel.startsWith('sample/')) return sendFile(res, SAMPLES, rel.slice(7), headers);
    return sendFile(res, path.join(here, 'content', id), rel || 'index.html', headers, `<!DOCTYPE html><script src="${base}__famnet.js"></script>`);
  }
  if ((m = /^\/players\/(.+)$/.exec(p))) return sendFile(res, PLAYERS, m[1], { 'access-control-allow-origin': '*' });

  // --- portal API: cookie only
  if (p.startsWith('/api/')) {
    if (!profile) return res.writeHead(401).end('no profile');
    const id = url.searchParams.get('id');
    if (p === '/api/launch') return res.end(JSON.stringify({ base: `/c/${sign(profile, id)}/${id}/` }));
    if (p === '/api/save' && req.method === 'POST') {
      let b = ''; for await (const c of req) if ((b += c).length > 262144) return res.writeHead(413).end();
      const { kind, key, value } = JSON.parse(b);
      const s = save(profile, id)[kind === 'store' ? 'store' : 'slots'];
      if (value === null) delete s[key]; else s[key] = value;
      return res.end('{}');
    }
    if (p === '/api/load') return res.end(JSON.stringify(save(profile, id).slots[url.searchParams.get('key')] ?? null));
    return res.writeHead(404).end();
  }
  if (p === '/raw-hostile') return sendFile(res, path.join(here, 'content/hostile'), 'index.html'); // no CSP, no sandbox: tests the client alone
  if (p === '/redirect') return res.writeHead(302, { location: url.searchParams.get('to'), 'access-control-allow-origin': '*' }).end(); // for the hostile page
  if (p === '/__log') return res.end(JSON.stringify({ log, saves: Object.fromEntries(saves) }));

  // --- portal shell for everything else
  sendFile(res, here, 'portal.html', {
    'set-cookie': 'profile=kid1; HttpOnly; SameSite=Strict; Path=/',
    'content-security-policy': `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src ${origin}/api/; frame-src ${origin}/c/; base-uri 'none'; form-action 'none'`,
  });
}).listen(PORT, '0.0.0.0', () => console.log('spike on', PORT));
