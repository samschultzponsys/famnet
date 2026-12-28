import type { Db } from './db.ts';

type Kind = 'text' | 'list' | 'bool' | 'number' | 'secret';
interface Def { env: string; kind: Kind; fallback: unknown }

// Every setting can be changed in Admin. An environment variable wins and locks it there.
const DEFS = {
  publicUrl: { env: 'PUBLIC_URL', kind: 'text', fallback: '' },
  trustedProxies: { env: 'TRUSTED_PROXIES', kind: 'list', fallback: [] },
  adminRemote: { env: 'ADMIN_REMOTE', kind: 'bool', fallback: false },
  homeNetworks: { env: 'HOME_NETWORKS', kind: 'list', fallback: [] },
  oidcIssuer: { env: 'OIDC_ISSUER', kind: 'text', fallback: '' },
  oidcClientId: { env: 'OIDC_CLIENT_ID', kind: 'text', fallback: '' },
  oidcClientSecret: { env: 'OIDC_CLIENT_SECRET', kind: 'secret', fallback: '' },
  oidcName: { env: 'OIDC_NAME', kind: 'text', fallback: 'Single sign-on' },
  oidcAuto: { env: 'OIDC_AUTO_REDIRECT', kind: 'bool', fallback: false },
  updateCheck: { env: 'UPDATE_CHECK', kind: 'bool', fallback: false },
  githubToken: { env: 'GITHUB_TOKEN', kind: 'secret', fallback: '' },
  maxUploadMb: { env: 'MAX_UPLOAD_MB', kind: 'number', fallback: 512 },
  backupKeep: { env: 'BACKUP_KEEP', kind: 'number', fallback: 14 },
} satisfies Record<string, Def>;

export type SettingKey = keyof typeof DEFS;
type Value<K extends SettingKey> = (typeof DEFS)[K]['kind'] extends 'bool' ? boolean : (typeof DEFS)[K]['kind'] extends 'number' ? number : (typeof DEFS)[K]['kind'] extends 'list' ? string[] : string;

function parse(kind: Kind, raw: unknown): unknown {
  if (kind === 'bool') return raw === true || /^(1|true|yes|on)$/i.test(String(raw));
  if (kind === 'number') { const n = Number(raw); if (!Number.isFinite(n) || n < 1) throw new Error('Enter a number above zero.'); return Math.floor(n); }
  if (kind === 'list') return (Array.isArray(raw) ? raw : String(raw).split(',')).map((x) => String(x).trim()).filter(Boolean);
  return String(raw).trim();
}

export class Settings {
  #db: Db; #env: NodeJS.ProcessEnv;
  constructor(db: Db, env: NodeJS.ProcessEnv) { this.#db = db; this.#env = env; }
  locked(key: SettingKey) { return (this.#env[DEFS[key].env] ?? '') !== ''; }
  get<K extends SettingKey>(key: K): Value<K> {
    const d = DEFS[key];
    if (this.locked(key)) return parse(d.kind, this.#env[d.env]) as Value<K>;
    const row = this.raw(key);
    return (row === undefined ? d.fallback : JSON.parse(row)) as Value<K>;
  }
  set(key: string, value: unknown) {
    if (!Object.hasOwn(DEFS, key)) throw new Error(`Unknown setting ${key}`);
    const k = key as SettingKey;
    if (this.locked(k)) throw new Error(`This is set by the ${DEFS[k].env} environment variable.`);
    this.putRaw(k, JSON.stringify(parse(DEFS[k].kind, value)));
  }
  /** Internal state that never shows in Admin. */
  raw(key: string) { return this.#db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)?.value; }
  putRaw(key: string, value: string) { this.#db.run('INSERT INTO settings VALUES (?, ?) ON CONFLICT DO UPDATE SET value = excluded.value', key, value); }
  /** For Admin. Secrets only say whether they are set. */
  describe() {
    return Object.fromEntries((Object.keys(DEFS) as SettingKey[]).map((k) => {
      const v = this.get(k), secret = DEFS[k].kind === 'secret';
      return [k, { value: secret ? '' : v, isSet: secret ? v !== '' : undefined, lockedBy: this.locked(k) ? DEFS[k].env : null }];
    }));
  }
}
