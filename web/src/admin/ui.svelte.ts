import { api, ApiError } from '../lib/api.ts';
export const ui = $state({ toast: '', bad: false, ask: null as null | { title: string; text: string; yes: string; danger: boolean; done: (ok: boolean) => void } });
let t: ReturnType<typeof setTimeout>;
export function say(text: string, bad = false) { clearTimeout(t); ui.toast = text; ui.bad = bad; t = setTimeout(() => (ui.toast = ''), bad ? 7000 : 3500); }
export const ask = (title: string, text: string, yes: string, danger = true) => new Promise<boolean>((done) => { ui.ask = { title, text, yes, danger, done: (ok) => { ui.ask = null; done(ok); } }; });
/** Runs an Admin call, shows what went wrong, and gives null when it did. */
export async function run<T = any>(path: string, method = 'GET', body?: unknown, ok = ''): Promise<T | null> {
  try { const r = await api<T>(path, method, body); if (ok) say(ok); return r; }
  catch (e) { const x = e as ApiError; if (x.status === 401) location.href = '/login'; else say(x.message, true); return null; }
}
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const SECTION_NAMES: Record<string, string> = { library: 'Library', arcade: 'Arcade', studio: 'Studio', museum: 'Museum', aquarium: 'Aquarium', pets: 'Pets', messages: 'Messages', mystuff: 'My Stuff' };
/** Sections that do something today. The rest arrive in later versions, so they are not offered yet. */
export const LIVE_SECTIONS = ['library', 'arcade', 'studio', 'museum', 'aquarium', 'pets'];
export const clock = (m: number) => new Date(2000, 0, 1, 0, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const hoursText = (h: [number, number]) => h[0] === 0 && h[1] === 1440 ? 'Open all day' : `Open ${clock(h[0])} to ${clock(h[1])}`;
export const mins = (m: number) => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
export const size = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
export const ago = (at: number | null) => { if (!at) return 'never'; const s = (Date.now() - at) / 1000; return s < 90 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(at).toLocaleDateString(); };
