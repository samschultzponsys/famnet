import crypto from 'node:crypto';
import type { Db } from './db.ts';

export const token = () => crypto.randomBytes(32).toString('base64url');
export const sha = (s: string) => crypto.createHash('sha256').update(s).digest('base64url');
export const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// No 0/O, 1/I/L or U: easy to read aloud and type.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const shortCode = () => Array.from({ length: 8 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, '');

const N = 2 ** 15, OPTS = { N, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const scrypt = (s: string, salt: Buffer) => new Promise<Buffer>((ok, no) => crypto.scrypt(s.normalize('NFKC'), salt, 32, OPTS, (e, k) => (e ? no(e) : ok(k))));
export async function hashSecret(s: string) { const salt = crypto.randomBytes(16); return `${salt.toString('base64url')}.${(await scrypt(s, salt)).toString('base64url')}`; }
export async function checkSecret(s: string, stored: string | null) {
  // Hash even with nothing to compare, so timing does not reveal which accounts exist.
  const [salt, want] = (stored ?? `${'A'.repeat(22)}.`).split('.');
  const got = (await scrypt(s, Buffer.from(salt, 'base64url'))).toString('base64url');
  return stored !== null && same(got, want);
}

/** Counts wrong guesses per key. After `free` misses, waits double from one minute up to fifteen. Survives restarts. */
export class Lockout {
  #db: Db; #free: number;
  constructor(db: Db, free = 5) { this.#db = db; this.#free = free; }
  /** Seconds left to wait, or 0. */
  wait(key: string, now = Date.now()) {
    const r = this.#db.get<{ until: number }>('SELECT until FROM attempts WHERE key = ?', key);
    return r && r.until > now ? Math.ceil((r.until - now) / 1000) : 0;
  }
  /** Counts the try before checking it, so parallel guesses cannot slip through. */
  begin(key: string, now = Date.now()) {
    const fails = (this.#db.get<{ fails: number }>('SELECT fails FROM attempts WHERE key = ?', key)?.fails ?? 0) + 1;
    const over = fails - this.#free;
    const until = over >= 0 ? now + Math.min(15, 2 ** over) * 60_000 : 0;
    this.#db.run('INSERT INTO attempts VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET fails = excluded.fails, until = excluded.until', key, fails, until);
  }
  clear(key: string) { this.#db.run('DELETE FROM attempts WHERE key = ?', key); }
}
