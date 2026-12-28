import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// Each entry runs once, in order. Never edit a released entry; add a new one.
const MIGRATIONS = [`
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE parents (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password TEXT, oidc_sub TEXT UNIQUE, created INTEGER NOT NULL);
CREATE TABLE passkeys (id TEXT PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES parents(id) ON DELETE CASCADE, public_key BLOB NOT NULL, counter INTEGER NOT NULL, transports TEXT, name TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE parent_sessions (id TEXT PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES parents(id) ON DELETE CASCADE, created INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE profiles (id INTEGER PRIMARY KEY, nickname TEXT NOT NULL, avatar TEXT NOT NULL, birthday TEXT NOT NULL, group_id TEXT NOT NULL, overrides TEXT NOT NULL DEFAULT '{}', secret TEXT, accent TEXT, ended_day TEXT, open_until INTEGER, created INTEGER NOT NULL);
CREATE TABLE devices (id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, token TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, last_seen INTEGER, revoked INTEGER);
CREATE TABLE device_profiles (device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE, profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, PRIMARY KEY (device_id, profile_id));
CREATE TABLE enroll_codes (code TEXT PRIMARY KEY, name TEXT NOT NULL, profile_ids TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE kid_sessions (id TEXT PRIMARY KEY, profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, device_id INTEGER NOT NULL REFERENCES devices(id) ON DELETE CASCADE, created INTEGER NOT NULL);
CREATE TABLE usage (profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, day TEXT NOT NULL, section TEXT NOT NULL, seconds REAL NOT NULL, PRIMARY KEY (profile_id, day, section));
CREATE TABLE bonus (profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, day TEXT NOT NULL, minutes INTEGER NOT NULL, PRIMARY KEY (profile_id, day));
CREATE TABLE content (id TEXT PRIMARY KEY, source TEXT NOT NULL, manifest TEXT, error TEXT, approved INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, overrides TEXT NOT NULL DEFAULT '{}', present INTEGER NOT NULL DEFAULT 1, added INTEGER NOT NULL);
CREATE TABLE content_rules (profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, content_id TEXT NOT NULL REFERENCES content(id) ON DELETE CASCADE, rule TEXT NOT NULL, PRIMARY KEY (profile_id, content_id));
CREATE TABLE opens (profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, content_id TEXT NOT NULL REFERENCES content(id) ON DELETE CASCADE, last INTEGER NOT NULL, PRIMARY KEY (profile_id, content_id));
CREATE TABLE favorites (profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, content_id TEXT NOT NULL REFERENCES content(id) ON DELETE CASCADE, added INTEGER NOT NULL, PRIMARY KEY (profile_id, content_id));
CREATE TABLE saves (profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, content_id TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (profile_id, content_id, kind, key));
CREATE TABLE attempts (key TEXT PRIMARY KEY, fails INTEGER NOT NULL, until INTEGER NOT NULL);
`, `
CREATE TABLE creations (id INTEGER PRIMARY KEY, profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, content_id TEXT NOT NULL, slot TEXT, title TEXT NOT NULL, ext TEXT NOT NULL, bytes INTEGER NOT NULL, updated INTEGER NOT NULL, deleted INTEGER);
CREATE INDEX creations_by_profile ON creations (profile_id, content_id, slot);
CREATE TABLE discoveries (profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE, day TEXT NOT NULL, ids TEXT NOT NULL, PRIMARY KEY (profile_id, day));
ALTER TABLE devices ADD COLUMN options TEXT NOT NULL DEFAULT '{}';
ALTER TABLE devices ADD COLUMN client TEXT;
`];

export class Db {
  file: string;
  #sql!: DatabaseSync;
  #cache = new Map<string, StatementSync>();
  constructor(file: string) { this.file = file; this.#open(); }

  #open() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    this.#cache.clear();
    this.#sql = new DatabaseSync(this.file);
    fs.chmodSync(this.file, 0o600);
    this.#sql.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    const { user_version: at } = this.get<{ user_version: number }>('PRAGMA user_version')!;
    if (at > MIGRATIONS.length) throw new Error('This database was made by a newer version of FamNet.');
    for (let v = at; v < MIGRATIONS.length; v++) this.tx(() => this.#sql.exec(`${MIGRATIONS[v]}; PRAGMA user_version = ${v + 1};`));
  }
  #stmt(sql: string) {
    let s = this.#cache.get(sql);
    if (!s) this.#cache.set(sql, (s = this.#sql.prepare(sql)));
    return s;
  }
  get<T>(sql: string, ...args: SQLInputValue[]) { return this.#stmt(sql).get(...args) as T | undefined; }
  all<T>(sql: string, ...args: SQLInputValue[]) { return this.#stmt(sql).all(...args) as T[]; }
  run(sql: string, ...args: SQLInputValue[]) { return this.#stmt(sql).run(...args); }
  tx<T>(fn: () => T): T {
    this.#sql.exec('BEGIN IMMEDIATE');
    try { const r = fn(); this.#sql.exec('COMMIT'); return r; } catch (e) { this.#sql.exec('ROLLBACK'); throw e; }
  }
  backupTo(file: string) { this.run('VACUUM INTO ?', file); }
  /** Swaps in a backup after checking that it is a FamNet database. The old one is kept beside it. */
  restoreFrom(file: string) {
    const test = new DatabaseSync(file, { readOnly: true });
    try {
      const ok = test.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
      const v = test.prepare('PRAGMA user_version').get() as { user_version: number };
      if (ok.integrity_check !== 'ok' || !v.user_version || v.user_version > MIGRATIONS.length) throw new Error('Not a usable FamNet backup.');
      test.prepare('SELECT count(*) FROM parents').get();
    } finally { test.close(); }
    this.close();
    fs.renameSync(this.file, `${this.file}.before-restore`);
    for (const x of ['-wal', '-shm']) fs.rmSync(this.file + x, { force: true });
    fs.copyFileSync(file, this.file);
    this.#open();
  }
  close() { this.#cache.clear(); this.#sql.close(); }
}
