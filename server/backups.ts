import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './db.ts';
import type { Settings } from './settings.ts';
import { dayOf } from './time.ts';
import { UserError } from './content.ts';

const NAME = /^famnet-[\w-]+\.db$/;
/** Copies of the database: profiles, settings, devices, time and saves. Content folders are plain files and are not included. */
export class Backups {
  #db: Db; #settings: Settings; dir: string;
  constructor(db: Db, settings: Settings, data: string) { this.#db = db; this.#settings = settings; this.dir = path.join(data, 'backups'); fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 }); }
  list() {
    return fs.readdirSync(this.dir).filter((n) => NAME.test(n)).map((name) => { const s = fs.statSync(path.join(this.dir, name)); return { name, size: s.size, at: s.mtimeMs }; }).sort((a, b) => b.at - a.at);
  }
  file(name: string) { if (!NAME.test(name) || !fs.existsSync(path.join(this.dir, name))) throw new UserError('That backup is not there.'); return path.join(this.dir, name); }
  make(label: string) { const name = `famnet-${label}.db`; const f = path.join(this.dir, name); fs.rmSync(f, { force: true }); this.#db.backupTo(f); fs.chmodSync(f, 0o600); return name; }
  auto(now: number) {
    const name = `famnet-${dayOf(now)}-auto.db`;
    if (fs.existsSync(path.join(this.dir, name))) return;
    this.make(`${dayOf(now)}-auto`);
    for (const b of this.list().filter((x) => x.name.endsWith('-auto.db')).slice(this.#settings.get('backupKeep'))) fs.rmSync(path.join(this.dir, b.name));
  }
  restore(file: string) { try { this.#db.restoreFrom(file); } catch (e) { throw new UserError(`Nothing was changed. ${(e as Error).message}`); } }
}
