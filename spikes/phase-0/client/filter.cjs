// One decision, one place. Compares parsed parts; never string prefixes.
const WS = { 'http:': 'ws:', 'https:': 'wss:' };
module.exports = (server) => {
  const s = new URL(server);
  const port = (u) => u.port || { 'http:': '80', 'ws:': '80', 'https:': '443', 'wss:': '443' }[u.protocol];
  return (raw, { navigation = false } = {}) => {
    let u; try { u = new URL(raw); } catch { return false; }
    if (!navigation && (u.protocol === 'data:' || u.protocol === 'blob:')) return true; // no network involved
    if (u.username || u.password) return false;
    return (u.protocol === s.protocol || (!navigation && u.protocol === WS[s.protocol])) && u.hostname === s.hostname && port(u) === port(s);
  };
};
