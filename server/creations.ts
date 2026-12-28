import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './db.ts';
import { UserError } from './content.ts';

const LIMIT = { bytes: 4 * 1024 * 1024, side: 4096, count: 1000, total: 300 * 1024 * 1024 }, KEEP = 30 * 864e5;
interface Row { id: number; profile_id: number; content_id: string; slot: string | null; title: string; ext: string; bytes: number; updated: number; deleted: number | null }

/** Only real PNG and JPEG pictures of a sensible size. Returns the file ending, or null. */
function kindOf(b: Buffer): 'png' | 'jpg' | null {
  if (b.length > 24 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && b.toString('latin1', 12, 16) === 'IHDR') return [b.readUInt32BE(16), b.readUInt32BE(20)].every((n) => n > 0 && n <= LIMIT.side) ? 'png' : null;
  return b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpg' : null;
}

/** Pictures kids keep. Files in /data/creations/<profile>/, details in the database. */
export class Creations {
  #db: Db; #root: string;
  constructor(db: Db, data: string) { this.#db = db; this.#root = path.join(data, 'creations'); }
  #file(r: Pick<Row, 'id' | 'profile_id' | 'ext'>) { return path.join(this.#root, String(r.profile_id), `${r.id}.${r.ext}`); }

  save(profileId: number, contentId: string, image: string, title: string, slot: string | null, now: number) {
    const m = /^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image), data = m && Buffer.from(m[1], 'base64'), ext = data && kindOf(data);
    if (!data || !ext) throw new UserError("That picture can't be saved.");
    if (data.length > LIMIT.bytes) throw new UserError('That picture is too big to save.');
    // The same slot is the same piece of work, so saving again updates it.
    const old = slot ? this.#db.get<Row>('SELECT * FROM creations WHERE profile_id = ? AND content_id = ? AND slot = ? AND deleted IS NULL', profileId, contentId, slot) : undefined;
    const u = this.#db.get<{ n: number; b: number }>('SELECT count(*) AS n, coalesce(sum(bytes), 0) AS b FROM creations WHERE profile_id = ?', profileId)!;
    if ((!old && u.n >= LIMIT.count) || u.b - (old?.bytes ?? 0) + data.length > LIMIT.total) throw new UserError('My Stuff is full. Take something out first.');
    return this.#db.tx(() => {
      const id = old ? old.id : Number(this.#db.run('INSERT INTO creations (profile_id, content_id, slot, title, ext, bytes, updated) VALUES (?, ?, ?, ?, ?, ?, ?)', profileId, contentId, slot, title, ext, data.length, now).lastInsertRowid);
      if (old) this.#db.run('UPDATE creations SET title = ?, ext = ?, bytes = ?, updated = ? WHERE id = ?', title, ext, data.length, now, id);
      const f = this.#file({ id, profile_id: profileId, ext }); fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(`${f}.new`, data); fs.renameSync(`${f}.new`, f); if (old && old.ext !== ext) fs.rmSync(this.#file(old), { force: true });
      return id;
    });
  }
  list(profileId: number) { return this.#db.all<Row>('SELECT * FROM creations WHERE profile_id = ? AND deleted IS NULL ORDER BY updated DESC, id DESC', profileId); }
  /** Null unless it belongs to this kid. */
  image(profileId: number, id: number) {
    const r = this.#db.get<Row>('SELECT * FROM creations WHERE id = ? AND profile_id = ?', id, profileId); if (!r) return null;
    try { return { type: r.ext === 'png' ? 'image/png' : 'image/jpeg', data: fs.readFileSync(this.#file(r)) }; } catch { return null; }
  }
  /** Kept for 30 days after a kid takes it out, so a slip is never final. */
  drop(profileId: number, id: number, now: number | null) { this.#db.run('UPDATE creations SET deleted = ? WHERE id = ? AND profile_id = ?', now, id, profileId); }
  sweep(now: number) { for (const r of this.#db.all<Row>('SELECT * FROM creations WHERE deleted < ?', now - KEEP)) { fs.rmSync(this.#file(r), { force: true }); this.#db.run('DELETE FROM creations WHERE id = ?', r.id); } }
  forget(profileId: number) { fs.rmSync(path.join(this.#root, String(profileId)), { recursive: true, force: true }); }
}
