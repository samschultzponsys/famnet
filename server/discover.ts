import crypto from 'node:crypto';
import type { Db } from './db.ts';
import type { Item } from './content.ts';

/** Three things for today, from what this kid may open and hasn't opened lately. The same three all day, on every device. */
export function discover(db: Db, profileId: number, items: Item[], day: string, now: number): string[] {
  const can = new Map(items.map((i) => [i.id, i])); if (items.length < 5) return [];
  const row = db.get<{ ids: string }>('SELECT ids FROM discoveries WHERE profile_id = ? AND day = ?', profileId, day);
  const kept = row ? (JSON.parse(row.ids) as string[]).filter((id) => can.has(id)) : [];
  if (kept.length === 3) return kept;
  const last = new Map(db.all<{ content_id: string; last: number }>('SELECT content_id, last FROM opens WHERE profile_id = ?', profileId).map((r) => [r.content_id, r.last]));
  const before = new Set(db.all<{ ids: string }>('SELECT ids FROM discoveries WHERE profile_id = ? AND day < ? ORDER BY day DESC LIMIT 2', profileId, day).flatMap((r) => JSON.parse(r.ids) as string[]));
  const dice = (id: string) => crypto.createHash('sha256').update(`${profileId}/${day}/${id}`).digest('hex');
  // Longest unopened first, in week-long steps so the dice still decide. Yesterday's picks go to the back.
  const age = (id: string) => (before.has(id) ? 1 : 0) + (last.has(id) ? Math.max(0, 4 - Math.floor((now - last.get(id)!) / (7 * 864e5))) * 2 : 0);
  const pool = items.filter((i) => !kept.includes(i.id)).sort((a, b) => age(a.id) - age(b.id) || (dice(a.id) < dice(b.id) ? -1 : 1));
  const picks = [...kept];
  while (picks.length < 3 && pool.length) { const used = new Set(picks.map((id) => can.get(id)!.section)), best = age(pool[0].id), n = pool.findIndex((i) => age(i.id) === best && !used.has(i.section)); picks.push(pool.splice(Math.max(0, n), 1)[0].id); }
  db.run('INSERT INTO discoveries VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET ids = excluded.ids', profileId, day, JSON.stringify(picks));
  db.run('DELETE FROM discoveries WHERE day < ? AND profile_id = ? AND day NOT IN (SELECT day FROM discoveries WHERE profile_id = ? ORDER BY day DESC LIMIT 7)', day, profileId, profileId);
  return picks;
}
