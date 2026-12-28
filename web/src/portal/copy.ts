// The same facts, said the right way for each age. Section names stay plain; only sentences change.
import type { TimeState } from '../../../server/time.ts';

export const SECTION_NAMES: Record<string, string> = { library: 'Library', arcade: 'Arcade', studio: 'Studio', museum: 'Museum', aquarium: 'Aquarium', pets: 'Pets', messages: 'Messages', mystuff: 'My Stuff' };
export const young = (look: string) => look === 'g3' || look === 'g6';

export function opens(at: number | null) {
  if (!at) return '';
  const d = new Date(at), now = new Date(), days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
  const midnight = d.getHours() === 0 && d.getMinutes() === 0;
  if (midnight && days > 0) return days === 1 ? 'tomorrow' : `on ${d.toLocaleDateString([], { weekday: 'long' })}`;
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  return days === 0 ? `at ${time}` : days === 1 ? `tomorrow at ${time}` : `${d.toLocaleDateString([], { weekday: 'long' })} at ${time}`;
}
export function doneText(look: string, s: TimeState): [string, string] {
  const at = opens(s.opensAt), little = young(look);
  if (s.reason === 'paused') return little ? ['Break time!', 'A grown-up pressed pause.'] : ['Paused', 'A parent paused FamNet. It picks up right where you left off.'];
  const back = little ? `See you ${at || 'soon'}!` : `FamNet opens again ${at || 'soon'}.`;
  if (s.reason === 'hours') return little ? ['FamNet is asleep', back] : ["It's closed for now", back];
  return little ? ['All done for today!', `Your things are safe. ${back}`] : ["That's it for today", `Everything you made is saved. ${back}`];
}
export function warnText(look: string, minutes: number) {
  if (look === 'g3') return minutes > 2 ? 'The sun is getting low!' : 'Almost bedtime for the sun!';
  if (look === 'g6') return minutes > 2 ? '10 more minutes!' : '2 more minutes. Finish up!';
  return minutes > 2 ? '10 minutes left' : '2 minutes left. Now is a good time to finish up.';
}
export function leftText(sec: number | null) {
  if (sec === null) return 'No limit';
  const m = Math.ceil(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}
