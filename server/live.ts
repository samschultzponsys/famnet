import type { WebSocket } from 'ws';

interface Conn { ws: WebSocket; profileId: number; deviceId: number; sessionId: string; last: string }
/** Open portals. Lets Admin actions land in a moment instead of at the next heartbeat. */
export class Live {
  #conns = new Set<Conn>();
  add(c: Omit<Conn, 'last'>) { const conn = { ...c, last: '' }; this.#conns.add(conn); c.ws.on('close', () => this.#conns.delete(conn)); return conn; }
  each(fn: (c: Conn) => void) { for (const c of [...this.#conns]) fn(c); }
  /** Sends only when something changed, unless forced. */
  send(c: Conn, msg: object, key: string, force = false) { if (!force && c.last === key) return; c.last = key; c.ws.send(JSON.stringify(msg)); }
  drop(match: (c: Conn) => boolean, why: 'signedout' | 'revoked') { this.each((c) => { if (match(c)) { this.#conns.delete(c); c.ws.close(why === 'revoked' ? 4001 : 4002, why); } }); }
  online(profileId: number) { return [...this.#conns].filter((c) => c.profileId === profileId).map((c) => c.deviceId); }
}
