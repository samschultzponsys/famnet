// Age groups are data. Nothing else in the code compares ages to decide how FamNet looks or behaves.

/** Allowed window for one weekday in minutes from midnight, or null for a day off. Index 0 is Sunday. */
export type DayHours = [number, number] | null;

export interface KidSettings {
  /** Which designed look the portal uses. Matches a group id. */
  look: string;
  mode: 'light' | 'dark' | 'auto';
  signIn: 'picture' | 'pin' | 'password';
  addressBar: boolean;
  /** Minutes a day, or null for no limit. */
  dailyMinutes: number | null;
  hours: DayHours[];
  /** Minutes a day for a section. A missing section has no limit of its own. */
  sectionLimits: Record<string, number>;
  hiddenSections: string[];
  /** null: follow the birthday, kept inside the group's range. A number fixes it. */
  contentAge: number | null;
}

export interface AgeGroup {
  id: string;
  name: string;
  min: number;
  max: number;
  blurb: string;
  settings: KidSettings;
}

export const SECTIONS = ['library', 'arcade', 'studio', 'museum', 'aquarium', 'pets', 'messages', 'mystuff'] as const;
export type Section = (typeof SECTIONS)[number];

/** Same window on school nights (Sun-Thu), a later end on Friday and Saturday. */
const week = (from: number, school: number, weekend: number): DayHours[] =>
  [0, 1, 2, 3, 4, 5, 6].map((d) => [from * 60, (d === 5 || d === 6 ? weekend : school) * 60]);

const base = { hiddenSections: [], sectionLimits: {}, contentAge: null };

export const GROUPS: AgeGroup[] = [
  { id: 'g3', name: '3–5', min: 3, max: 5, blurb: 'Big pictures, almost no words, playful motion.',
    settings: { ...base, look: 'g3', mode: 'light', signIn: 'picture', addressBar: false, dailyMinutes: 45, hours: week(7, 19, 19) } },
  { id: 'g6', name: '6–7', min: 6, max: 7, blurb: 'Still playful, with short words.',
    settings: { ...base, look: 'g6', mode: 'light', signIn: 'pin', addressBar: false, dailyMinutes: 60, hours: week(7, 19, 20) } },
  { id: 'g8', name: '8–10', min: 8, max: 10, blurb: 'Colorful and adventurous, never babyish.',
    settings: { ...base, look: 'g8', mode: 'auto', signIn: 'pin', addressBar: true, dailyMinutes: 90, hours: week(7, 20, 21) } },
  { id: 'g11', name: '11–13', min: 11, max: 13, blurb: 'Clean and calm, no cartoon styling.',
    settings: { ...base, look: 'g11', mode: 'auto', signIn: 'pin', addressBar: true, dailyMinutes: 120, hours: week(6, 21, 22) } },
  { id: 'g14', name: '14–16', min: 14, max: 16, blurb: 'Like a grown-up app: dense and dark.',
    settings: { ...base, look: 'g14', mode: 'dark', signIn: 'password', addressBar: true, dailyMinutes: 180, hours: week(6, 22, 23) } },
];

export const groupById = (id: string): AgeGroup => {
  const g = GROUPS.find((x) => x.id === id);
  if (!g) throw new Error(`Unknown age group ${id}`);
  return g;
};

/** Whole years on a given day. Birthday is YYYY-MM-DD and is compared as a plain date, never as a time. */
export function ageOn(birthday: string, today: string): number {
  const [by, bm, bd] = birthday.split('-').map(Number);
  const [y, m, d] = today.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

export const groupForAge = (age: number): AgeGroup =>
  GROUPS.find((g) => age <= g.max) ?? GROUPS[GROUPS.length - 1];

export type Overrides = Partial<KidSettings>;
export const effective = (groupId: string, overrides: Overrides): KidSettings => ({ ...groupById(groupId).settings, ...overrides });

export function contentAge(groupId: string, s: KidSettings, birthday: string, today: string): number {
  if (s.contentAge !== null) return s.contentAge;
  const g = groupById(groupId);
  return Math.min(g.max, Math.max(g.min, ageOn(birthday, today)));
}

/** What a move to another group would do. Overridden values stay put. */
export function previewMove(from: string, to: string, overrides: Overrides) {
  const a = groupById(from).settings, b = groupById(to).settings;
  const changes: { key: keyof KidSettings; from: unknown; to: unknown }[] = [];
  const kept: { key: keyof KidSettings; value: unknown }[] = [];
  for (const key of Object.keys(b) as (keyof KidSettings)[]) {
    if (key in overrides) kept.push({ key, value: overrides[key] });
    else if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) changes.push({ key, from: a[key], to: b[key] });
  }
  return { changes, kept };
}
