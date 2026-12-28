// The few things the app asks of Linux itself. Every program is started directly, never through a shell.
const { spawn } = require('node:child_process'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const run = (cmd, args, { input, timeout = 30_000 } = {}) => new Promise((done) => {
  let out = '', err = ''; const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], timeout, env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  p.stdout.on('data', (d) => { if (out.length < 1e6) out += d; }); p.stderr.on('data', (d) => { if (err.length < 1e5) err += d; }); p.stdin.on('error', () => {});
  p.on('error', (e) => done({ code: -1, out, err: e.code === 'ENOENT' ? 'missing' : e.message })); p.on('close', (code) => done({ code: code ?? 1, out, err })); p.stdin.end(input ?? '');
});
// nmcli -t separates fields with ":" and puts "\" before any ":" or "\" inside one.
const fields = (line) => { const o = ['']; for (let i = 0; i < line.length; i++) { if (line[i] === '\\') o[o.length - 1] += line[++i] ?? ''; else if (line[i] === ':') o.push(''); else o[o.length - 1] += line[i]; } return o; };
async function wifiList() {
  const r = await run('nmcli', ['-t', '-f', 'IN-USE,SIGNAL,SECURITY,SSID', 'device', 'wifi', 'list', '--rescan', 'auto']);
  if (r.code) throw new Error(r.err === 'missing' ? "This laptop doesn't use NetworkManager. Set up Wi-Fi from the normal desktop." : "Couldn't look for Wi-Fi. Is it switched on?");
  const best = new Map(); for (const l of r.out.split('\n')) { const [use, signal, security, ssid] = fields(l); if (!ssid) continue; const n = { ssid, on: use === '*', signal: Number(signal) || 0, locked: !!security && security !== '--', work: /802\.1X/.test(security ?? '') }; const old = best.get(ssid); if (!old || n.on || (!old.on && n.signal > old.signal)) best.set(ssid, n); }
  return [...best.values()].sort((a, b) => b.on - a.on || b.signal - a.signal).slice(0, 30);
}
async function wifiJoin(ssid, password) {
  // The password goes in through stdin: arguments can be read by every other program on the laptop.
  const known = (await run('nmcli', ['-t', '-f', 'NAME', 'connection', 'show'])).out.split('\n').map((l) => fields(l)[0]).includes(ssid);
  const r = known && !password ? await run('nmcli', ['connection', 'up', 'id', ssid], { timeout: 45_000 }) : await run('nmcli', [...(password ? ['--ask'] : []), 'device', 'wifi', 'connect', ssid], { input: password ? `${password}\n` : '', timeout: 45_000 });
  if (r.code) { if (!known) await run('nmcli', ['connection', 'delete', 'id', ssid]); throw new Error(/secret|password|psk/i.test(r.err + r.out) ? "That password didn't work." : "Couldn't join that network."); }
}
/** The address this laptop already uses to look for a sign-in page. Falls back to the family's own server. */
async function portalCheck(server) {
  const r = await run('busctl', ['--system', 'get-property', 'org.freedesktop.NetworkManager', '/org/freedesktop/NetworkManager', 'org.freedesktop.NetworkManager', 'ConnectivityCheckUri'], { timeout: 4000 });
  return /^s "(http:\/\/[^"\s]+)"/.exec(r.out)?.[1] ?? `http://${new URL(server).hostname}/`;
}
function startup(on) {
  const file = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', 'famnet.desktop');
  try { if (on) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '[Desktop Entry]\nType=Application\nName=FamNet\nExec=/usr/bin/famnet\nIcon=famnet\nX-GNOME-Autostart-enabled=true\n'); } else fs.rmSync(file, { force: true }); } catch { /* a read-only home folder: nothing to be done from here */ }
}
const flavor = () => (fs.existsSync('/run/ostree-booted') ? 'ostree' : fs.existsSync('/etc/debian_version') ? 'deb' : 'rpm');
const installer = (kind, file) => ({ ostree: ['rpm-ostree', 'install', '--uninstall=famnet', file], deb: ['apt-get', 'install', '-y', file], rpm: ['dnf', 'install', '-y', file] })[kind];
/** Saves the package, checks it against the checksum the family's server was built with, and only then asks Linux to install it. */
async function update({ body, want, name, dir, kind = flavor(), progress = () => {}, exec = run }) {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true, mode: 0o755 }); const file = path.join(dir, name), sum = crypto.createHash('sha256'); let n = 0;
  try {
    const out = fs.createWriteStream(file, { mode: 0o644 }); await new Promise((ok, no) => { out.once('open', ok); out.once('error', no); });
    for await (const c of body) { n += c.length; if (n > want.size) break; sum.update(c); if (!out.write(c)) await new Promise((r) => out.once('drain', r)); progress(n / want.size); }
    await new Promise((ok, no) => out.end((e) => (e ? no(e) : ok())));
    if (n !== want.size || sum.digest('hex') !== want.sha256) throw new Error("The download didn't match what your server expected, so it was thrown away. Try again.");
    const r = await exec('pkexec', installer(kind, file), { timeout: 15 * 60_000 });
    if (r.code) throw new Error(r.code === 126 || r.code === 127 || r.err === 'missing' ? "Linux needs this laptop's admin password to install. Sign in to the normal desktop and try there." : "The installer reported a problem, so nothing changed.");
    return { restart: kind === 'ostree' };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
module.exports = { run, fields, wifiList, wifiJoin, portalCheck, startup, flavor, installer, update };
