import type { TimeState } from '../../../server/time.ts';

interface Handlers { refresh: () => void; gone: (device: boolean) => void }

/** The line to the server: heartbeats up, clock and changes down. The server's clock is the one that counts. */
export class Line {
  state = $state<TimeState | null>(null);
  /** Counts down between messages, for display only. */
  left = $state<number | null>(null);
  offline = $state(false);
  open: string | null = null;
  #ws: WebSocket | null = null; #tries = 0; #stop = false; #timers: ReturnType<typeof setInterval>[] = []; #lostAt = 0; #since = 0; #heard = 0;
  #on: Handlers;
  constructor(on: Handlers) { this.#on = on; }

  start(first: TimeState) {
    this.#take(first); this.#connect();
    this.#timers = [setInterval(() => this.beat(), 10_000), setInterval(() => this.#second(), 1000)];
    document.addEventListener('visibilitychange', this.beat);
  }
  stop() { this.#stop = true; this.#timers.forEach(clearInterval); document.removeEventListener('visibilitychange', this.beat); this.#ws?.close(); }
  beat = () => { if (document.visibilityState === 'visible' && this.state?.allowed && this.#ws?.readyState === 1) this.#ws.send(JSON.stringify({ open: this.open })); };

  #take(s: TimeState) { this.state = s; this.left = s.remaining; this.#since = Date.now(); }
  #second() {
    if (this.state?.allowed && this.state.remaining !== null) this.left = Math.max(0, this.state.remaining - (document.visibilityState === 'visible' ? (Date.now() - this.#since) / 1000 : 0));
    // Playing on without the server is not an option: after a few seconds the offline screen covers everything.
    const quiet = this.#ws?.readyState !== 1 || (document.visibilityState === 'visible' && this.state?.allowed && Date.now() - this.#heard > 25_000 && this.#heard > 0);
    if (!quiet) { this.#lostAt = 0; this.offline = false; } else { this.#lostAt ||= Date.now(); if (Date.now() - this.#lostAt > 6000) this.offline = true; }
  }
  #connect() {
    if (this.#stop) return;
    const ws = (this.#ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/kid/live`));
    ws.onopen = () => { this.#tries = 0; this.#heard = Date.now(); this.beat(); };
    ws.onmessage = (e) => { this.#heard = Date.now(); const m = JSON.parse(e.data); if (m.type === 'state') this.#take(m.state); if (m.type === 'refresh') this.#on.refresh(); };
    ws.onclose = async (e) => {
      if (this.#stop) return;
      if (e.code === 4001 || e.code === 4002) return this.#on.gone(e.code === 4001);
      // A refused connection looks the same as a lost one, so ask.
      const r = await fetch('/api/kid/me').catch(() => null);
      if (r?.status === 401) return this.#on.gone((await r.json().catch(() => ({}))).code === 'device');
      setTimeout(() => this.#connect(), Math.min(8000, 500 * 2 ** this.#tries++));
    };
  }
}
