// What the laptop remembers, in one private file. The PIN is only ever here as a scrypt hash.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
module.exports = (dir) => {
  const file = path.join(dir, 'famnet.json'); let s = {};
  try { s = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run, or a damaged file: start again */ }
  const save = () => { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); const t = `${file}.new`; fs.writeFileSync(t, JSON.stringify(s), { mode: 0o600 }); fs.renameSync(t, file); };
  const set = (o) => { Object.assign(s, o); save(); };
  // Five free tries, then a wait that doubles from 30 seconds up to 15 minutes. It is saved, so restarting doesn't reset it.
  const wait = (now = Date.now()) => { const f = s.fails; if (!f) return 0; if (f.until - now > 15 * 60_000) set({ fails: { n: f.n, until: now + 15 * 60_000 } }); return Math.max(0, Math.ceil(((s.fails.until ?? 0) - now) / 1000)); };
  const checkPin = (pin, now = Date.now()) => {
    const left = wait(now); if (left) return { ok: false, wait: left };
    const [salt, hash] = String(s.pin ?? '').split('.'); let ok = false;
    // Count the try before checking it, so pulling the plug mid-check doesn't win a free one.
    const n = (s.fails?.n ?? 0) + 1; set({ fails: { n, until: n >= 5 ? now + Math.min(15 * 60_000, 30_000 * 2 ** (n - 5)) : 0 } });
    if (salt && hash) { const want = Buffer.from(hash, 'base64url'), got = crypto.scryptSync(String(pin).normalize('NFKC'), Buffer.from(salt, 'base64url'), want.length || 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }); ok = want.length >= 32 && crypto.timingSafeEqual(got, want); }
    if (ok) set({ fails: null }); return { ok, wait: ok ? 0 : wait(now) };
  };
  return { get: () => s, set, wait, checkPin };
};
