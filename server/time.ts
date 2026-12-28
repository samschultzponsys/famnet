import type { Db } from './db.ts';
import { contentAge, effective, type KidSettings, type Overrides } from '../shared/groups.ts';

export interface Profile { id: number; nickname: string; avatar: string; birthday: string; group_id: string; overrides: string; secret: string | null; accent: string | null; ended_day: string | null; open_until: number | null; created: number }
export type Reason = 'paused' | 'ended' | 'hours' | 'limit';
export interface TimeState { allowed: boolean; reason: Reason | null; /** Seconds left, or null for no limit. */ remaining: number | null; total: number | null; used: number; opensAt: number | null; blockedSections: string[] }

const pad = (n: number) => String(n).padStart(2, '0');
/** The server's local calendar day. The container's TZ decides, never the kid's device. */
export const dayOf = (now: number) => { const d = new Date(now); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const at = (now: number, addDays: number, minutes: number) => { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + addDays, 0, minutes).getTime(); };

export const settingsOf = (p: Profile): KidSettings => effective(p.group_id, JSON.parse(p.overrides) as Overrides);
export const contentAgeOf = (p: Profile, now = Date.now()) => contentAge(p.group_id, settingsOf(p), p.birthday, dayOf(now));

/** Heartbeats come every 10 s. A gap up to this long counts as continuous use. */
const GAP = 40, MIN_CHARGE = 10;

export class ScreenTime {
  #db: Db; #last = new Map<number, number>();
  constructor(db: Db) { this.#db = db; }

  usage(profileId: number, now: number) {
    const rows = this.#db.all<{ section: string; seconds: number }>('SELECT section, seconds FROM usage WHERE profile_id = ? AND day = ?', profileId, dayOf(now));
    return { total: rows.reduce((a, r) => a + r.seconds, 0), sections: Object.fromEntries(rows.map((r) => [r.section, r.seconds])) as Record<string, number> };
  }

  /** One clock per profile, shared by all devices, so two at once never count double. */
  beat(profileId: number, section: string, now: number) {
    const last = this.#last.get(profileId);
    this.#last.set(profileId, Math.max(now, last ?? 0));
    if (last === undefined) return;
    const gap = (now - last) / 1000;
    // A long gap normally means a break. Charge a little anyway, so spacing beats out does not give free time.
    const add = gap <= 0 ? 0 : gap <= GAP ? gap : MIN_CHARGE;
    if (add) this.#db.run('INSERT INTO usage VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET seconds = seconds + excluded.seconds', profileId, dayOf(now), section, add);
  }

  /** True for a minute after the last heartbeat, so work can be saved when time runs out. */
  recent(profileId: number, now: number) { return now - (this.#last.get(profileId) ?? 0) < 60_000; }

  state(p: Profile, paused: boolean, now: number): TimeState {
    const s = settingsOf(p), day = dayOf(now), used = this.usage(p.id, now);
    const bonus = this.#db.get<{ minutes: number }>('SELECT minutes FROM bonus WHERE profile_id = ? AND day = ?', p.id, day)?.minutes ?? 0;
    const total = s.dailyMinutes === null ? null : (s.dailyMinutes + bonus) * 60;
    const byLimit = total === null ? Infinity : total - used.total;

    const d = new Date(now), minute = d.getHours() * 60 + d.getMinutes();
    const today = s.hours[d.getDay()];
    let closes = today && minute >= today[0] && minute < today[1] ? at(now, 0, today[1]) : 0;
    if (p.open_until && p.open_until > closes) closes = p.open_until;
    const byHours = (closes - now) / 1000;

    const reason: Reason | null = paused ? 'paused' : p.ended_day === day ? 'ended' : byHours <= 0 ? 'hours' : byLimit <= 0 ? 'limit' : null;
    let opensAt: number | null = null;
    if (reason && reason !== 'paused') {
      for (let i = reason === 'hours' && today && minute < today[0] ? 0 : 1; i < 8 && opensAt === null; i++) {
        const h = s.hours[(d.getDay() + i) % 7];
        if (h) opensAt = at(now, i, h[0]);
      }
    }
    const left = Math.min(byLimit, byHours);
    return {
      allowed: !reason, reason, opensAt, used: Math.round(used.total), total,
      remaining: reason ? 0 : total === null && byHours > 6 * 3600 ? null : Math.max(0, Math.round(left)),
      blockedSections: Object.entries(s.sectionLimits).filter(([k, m]) => (used.sections[k] ?? 0) >= m * 60).map(([k]) => k),
    };
  }

  /** Adds minutes for today and makes sure they can be used, even after bedtime or after "end for today". */
  add(p: Profile, minutes: number, now: number) {
    const day = dayOf(now), s = settingsOf(p);
    this.#db.tx(() => {
      const had = this.#db.get<{ minutes: number }>('SELECT minutes FROM bonus WHERE profile_id = ? AND day = ?', p.id, day)?.minutes ?? 0;
      // Someone far over the limit would otherwise get nothing from "add 15 minutes".
      const over = s.dailyMinutes === null ? 0 : Math.max(0, Math.ceil(this.usage(p.id, now).total / 60 - s.dailyMinutes - had));
      this.#db.run('INSERT INTO bonus VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET minutes = excluded.minutes', p.id, day, had + over + minutes);
      const d = new Date(now), today = s.hours[d.getDay()], m = d.getHours() * 60 + d.getMinutes();
      const open = today && m >= today[0] ? at(now, 0, today[1]) : 0;
      const need = now + minutes * 60_000;
      this.#db.run('UPDATE profiles SET ended_day = NULL, open_until = ? WHERE id = ?', Math.max(p.open_until ?? 0, open < need ? need : 0) || null, p.id);
    });
  }
}
