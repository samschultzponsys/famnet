// Turns what a parent types into the addresses worth trying. Plain http is only for the home network: anywhere else it could be read or changed on the way.
const net = require('node:net');
const home = (h) => {
  const host = h.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIPv4(host)) { const [a, b] = host.split('.').map(Number); return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254); }
  if (net.isIPv6(host)) return host === '::1' || /^f[cd]|^fe[89ab]/.test(host);
  return !host.includes('.') || /\.(local|lan|home|internal|home\.arpa)$/.test(host);
};
function candidates(typed) {
  const t = String(typed).trim(), bad = () => { throw new Error("That doesn't look like an address. It should look like the one in Admin, under Add a device."); };
  if (!t || t.length > 300 || /\s/.test(t)) bad();
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(t)?.[1].toLowerCase(); if (scheme && scheme !== 'https' && scheme !== 'http') bad();
  const parse = (s) => { let u; try { u = new URL(s); } catch { return bad(); } if (!u.hostname || u.username || u.password) bad(); return u; };
  if (scheme === 'https') return [parse(t).origin];
  const u = parse(scheme ? t : `http://${t}`), secure = parse(scheme ? t.replace(/^http/i, 'https') : `https://${t}`).origin;
  if (scheme === 'http') { if (!home(u.hostname)) throw new Error('Outside your home, the address has to start with https://'); return [u.origin]; }
  return home(u.hostname) ? (u.port ? [u.origin, secure] : [secure, u.origin]) : [secure];
}
const newer = (a, b) => { const [x, y] = [a, b].map((v) => String(v).split('.').map(Number)); return x[0] > y[0] || (x[0] === y[0] && (x[1] || 0) > (y[1] || 0)); };
module.exports = { candidates, home, newer };
