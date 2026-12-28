import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { Ajv, type ValidateFunction } from 'ajv';
import yauzl from 'yauzl';
import type { Db } from './db.ts';
import { contentAgeOf, settingsOf, type Profile } from './time.ts';
import { token } from './crypto.ts';

export interface Manifest {
  schema: 1; id: string; title: string; description?: string; type: string; entry: string; thumb?: string; address?: string; section: string;
  ages: { min: number; max: number }; tags?: string[]; size?: { width: number; height: number }; input?: string[]; saves?: boolean; license: string; source?: string;
}
type Source = 'builtin' | 'folder' | 'zim';
interface Row { id: string; source: Source; manifest: string | null; error: string | null; approved: number; hidden: number; overrides: string; present: number }
export type ContentOverrides = Partial<Pick<Manifest, 'title' | 'ages' | 'section'>>;
export interface Item extends Manifest { source: Source; dir: string; approved: boolean; hidden: boolean; overrides: ContentOverrides; original: Manifest }

const PLAYABLE = new Set(['html5']);
/** Books come from the Library as ZIM files, never from a content folder. */
const playable = (source: Source, type: string) => (source === 'zim' ? type === 'zim' : PLAYABLE.has(type));
const LIMITS = { files: 5000, ratio: 200, name: 240 };
export class UserError extends Error { statusCode = 400; }

export class Content {
  #db: Db; #roots: Record<'builtin' | 'folder', string>; #tmp: string; #validate: ValidateFunction<Manifest>;
  /** Set by the app: the books the Library can read right now. */
  books: () => Manifest[] = () => [];
  constructor(db: Db, builtin: string, data: string, schema: object) {
    this.#db = db; this.#roots = { builtin, folder: path.join(data, 'content') }; this.#tmp = path.join(data, 'tmp');
    this.#validate = new Ajv({ allErrors: true }).compile<Manifest>(schema);
    fs.mkdirSync(this.#roots.folder, { recursive: true });
    fs.rmSync(this.#tmp, { recursive: true, force: true }); fs.mkdirSync(this.#tmp, { recursive: true });
  }

  /** Reads and checks one folder. Throws an Error written for a parent to read. */
  #read(dir: string, id: string | null): Manifest {
    let raw: string, m: unknown;
    const file = path.join(dir, 'manifest.json');
    try { if (fs.statSync(file).size > 65536) throw 0; raw = fs.readFileSync(file, 'utf8'); } catch { throw new UserError('There is no readable manifest.json in this folder.'); }
    try { m = JSON.parse(raw); } catch (e) { throw new UserError(`manifest.json is not valid JSON: ${(e as Error).message}`); }
    if (!this.#validate(m)) throw new UserError(`manifest.json has a problem: ${this.#validate.errors!.slice(0, 3).map((e) => `${e.instancePath.slice(1).replaceAll('/', '.') || 'file'} ${e.message}`).join('; ')}.`);
    if (id !== null && m.id !== id) throw new UserError(`The folder is named "${id}" but manifest.json says "${m.id}". They must match.`);
    if (m.ages.min > m.ages.max) throw new UserError('The youngest age is higher than the oldest age.');
    this.#noLinks(dir);
    for (const f of [m.entry, ...(m.thumb ? [m.thumb] : [])]) if (!fs.existsSync(path.join(dir, f))) throw new UserError(`manifest.json points to "${f}", which is not in the folder.`);
    return m;
  }
  #noLinks(dir: string) {
    let n = 0;
    for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (++n > LIMITS.files) throw new UserError(`There are more than ${LIMITS.files} files in this folder.`);
      if (!e.isFile() && !e.isDirectory()) throw new UserError(`"${e.name}" is a link or special file, which is not allowed.`);
    }
  }

  scan() {
    const seen = new Set<string>();
    for (const source of ['builtin', 'folder'] as const) {
      const root = this.#roots[source];
      if (!fs.existsSync(root)) continue;
      for (const e of fs.readdirSync(root, { withFileTypes: true })) {
        if (e.name.startsWith('.') || (!e.isDirectory() && !e.isSymbolicLink())) continue;
        const id = e.name;
        let manifest: Manifest | null = null, error: string | null = null;
        if (source === 'folder' && seen.has(id)) { console.warn(`Skipped content/${id}: FamNet already includes an item with that id.`); continue; }
        try { if (e.isSymbolicLink()) throw new UserError('This is a link, not a folder.'); manifest = this.#read(path.join(root, id), id); } catch (x) { error = (x as Error).message; }
        seen.add(id);
        this.#db.run(`INSERT INTO content (id, source, manifest, error, approved, added) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT DO UPDATE SET source = excluded.source, manifest = coalesce(excluded.manifest, manifest), error = excluded.error, present = 1,
          approved = CASE WHEN source <> excluded.source THEN excluded.approved ELSE approved END`,
          id, source, manifest && JSON.stringify(manifest), error, source === 'builtin' ? 1 : 0, Date.now());
      }
    }
    for (const m of this.books()) {
      seen.add(m.id);
      this.#db.run(`INSERT INTO content (id, source, manifest, error, approved, added) VALUES (?, 'zim', ?, NULL, 0, ?)
        ON CONFLICT DO UPDATE SET source = 'zim', manifest = excluded.manifest, error = NULL, present = 1, approved = CASE WHEN source <> 'zim' THEN 0 ELSE approved END`, m.id, JSON.stringify(m), Date.now());
    }
    for (const r of this.#db.all<{ id: string }>('SELECT id FROM content')) if (!seen.has(r.id)) this.#db.run('UPDATE content SET present = 0 WHERE id = ?', r.id);
  }

  #item(r: Row): Item {
    const original = JSON.parse(r.manifest!) as Manifest, overrides = JSON.parse(r.overrides) as ContentOverrides;
    return { ...original, ...overrides, original, overrides, source: r.source, dir: r.source === 'zim' ? '' : path.join(this.#roots[r.source], r.id), approved: !!r.approved, hidden: !!r.hidden };
  }
  get(id: string): Item | null {
    const r = this.#db.get<Row>('SELECT * FROM content WHERE id = ? AND present = 1 AND error IS NULL AND manifest IS NOT NULL', id);
    return r ? this.#item(r) : null;
  }
  /** Everything, including broken folders, for Admin. */
  all() {
    const rules = this.#db.all<{ profile_id: number; content_id: string; rule: string }>('SELECT * FROM content_rules');
    return this.#db.all<Row>('SELECT * FROM content WHERE present = 1 ORDER BY approved, id').map((r) => ({
      id: r.id, source: r.source, error: r.error, approved: !!r.approved, hidden: !!r.hidden,
      playable: !!r.manifest && playable(r.source, (JSON.parse(r.manifest) as Manifest).type),
      item: r.manifest ? (({ dir: _, ...x }) => x)(this.#item(r)) : null,
      rules: Object.fromEntries(rules.filter((x) => x.content_id === r.id).map((x) => [x.profile_id, x.rule])),
    }));
  }

  /** The single answer to "may this kid have this item?". Every route that touches content goes through it. */
  visibleTo(p: Profile): Item[] {
    const s = settingsOf(p), age = contentAgeOf(p);
    const rules = new Map(this.#db.all<{ content_id: string; rule: string }>('SELECT content_id, rule FROM content_rules WHERE profile_id = ?', p.id).map((r) => [r.content_id, r.rule]));
    return this.#db.all<Row>('SELECT * FROM content WHERE present = 1 AND approved = 1 AND hidden = 0 AND error IS NULL AND manifest IS NOT NULL ORDER BY id').map((r) => this.#item(r)).filter((i) => {
      if (!playable(i.source, i.type) || s.hiddenSections.includes(i.section)) return false;
      const rule = rules.get(i.id);
      return rule === 'allow' || (rule !== 'deny' && age >= i.ages.min && age <= i.ages.max);
    });
  }
  can(p: Profile, id: string) { return this.visibleTo(p).find((i) => i.id === id) ?? null; }

  /** Unpacks an untrusted zip to a private folder, checks it, then moves it into place. */
  async importZip(zip: string, maxBytes: number): Promise<{ id: string; replaced: boolean }> {
    const work = path.join(this.#tmp, token());
    try {
      fs.mkdirSync(work, { recursive: true });
      await unpack(zip, work, maxBytes);
      // Accept a zip of the folder as well as a zip of its contents.
      const top = fs.readdirSync(work).filter((n) => n !== '__MACOSX');
      const dir = !fs.existsSync(path.join(work, 'manifest.json')) && top.length === 1 ? path.join(work, top[0]) : work;
      const m = this.#read(dir, null);
      if (this.#db.get("SELECT 1 FROM content WHERE id = ? AND source = 'builtin' AND present = 1", m.id)) throw new UserError(`FamNet already includes an item called "${m.id}".`);
      const target = path.join(this.#roots.folder, m.id), replaced = fs.existsSync(target);
      const old = `${work}-old`;
      if (replaced) fs.renameSync(target, old);
      fs.renameSync(dir, target);
      fs.rmSync(old, { recursive: true, force: true });
      this.scan();
      // Replaced files are new files: a parent looks again before kids see them.
      this.#db.run('UPDATE content SET approved = 0 WHERE id = ?', m.id);
      return { id: m.id, replaced };
    } finally { fs.rmSync(work, { recursive: true, force: true }); }
  }
  sourceOf(id: string) { return this.#db.get<Row>('SELECT * FROM content WHERE id = ?', id)?.source ?? null; }
  remove(id: string) {
    const r = this.#db.get<Row>('SELECT * FROM content WHERE id = ?', id);
    if (!r || r.source !== 'folder') throw new UserError('Only content you added can be deleted.');
    fs.rmSync(path.join(this.#roots.folder, r.id), { recursive: true, force: true });
    this.#db.run('DELETE FROM content WHERE id = ?', id);
  }
  tmpFile() { return path.join(this.#tmp, `${token()}.zip`); }
}

function unpack(zip: string, dest: string, maxBytes: number) {
  return new Promise<void>((ok, no) => {
    yauzl.open(zip, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true }, (err, z) => {
      if (err) return no(new UserError('That is not a zip file FamNet can read.'));
      let files = 0, bytes = 0;
      const fail = (e: unknown) => { z.close(); no(e instanceof UserError ? e : new UserError(`This zip could not be unpacked: ${(e as Error).message}`)); };
      z.on('error', fail);
      z.on('end', () => ok());
      z.on('entry', (e) => {
        const name = e.fileName, mode = (e.externalFileAttributes >>> 16) & 0o170000;
        if (++files > LIMITS.files) return fail(new UserError(`This zip has more than ${LIMITS.files} files.`));
        if (mode !== 0 && mode !== 0o100000 && mode !== 0o040000) return fail(new UserError(`"${name}" is a link or special file, which is not allowed.`));
        const out = path.resolve(dest, name);
        if (name.length > LIMITS.name || name.includes('\0') || (out !== dest && !out.startsWith(dest + path.sep))) return fail(new UserError('This zip tries to write outside its own folder.'));
        if (e.isEncrypted()) return fail(new UserError('This zip has a password. Remove it and try again.'));
        if (name.endsWith('/')) { fs.mkdirSync(out, { recursive: true }); return z.readEntry(); }
        // Declared sizes first (cheap), then the real byte count while unpacking (yauzl also stops a file that lies about its size).
        if (bytes + e.uncompressedSize > maxBytes || (e.uncompressedSize > 1e6 && e.uncompressedSize > e.compressedSize * LIMITS.ratio)) return fail(new UserError('This zip unpacks to far more data than allowed.'));
        z.openReadStream(e, (er, rs) => {
          if (er) return fail(er);
          const count = new Transform({ transform(c, _, cb) { bytes += c.length; cb(bytes > maxBytes ? new UserError('This zip unpacks to far more data than allowed.') : null, c); } });
          fs.mkdirSync(path.dirname(out), { recursive: true });
          pipeline(rs, count, fs.createWriteStream(out, { flags: 'wx', mode: 0o644 })).then(() => z.readEntry(), fail);
        });
      });
      z.readEntry();
    });
  });
}
