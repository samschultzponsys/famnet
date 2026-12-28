const assert = require('node:assert/strict'), test = require('node:test'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { candidates, newer } = require('../src/address.cjs'), makeStore = require('../src/store.cjs'), sys = require('../src/system.cjs');
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'fam-app-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const hash = (pin) => { const s = crypto.randomBytes(16); return `${s.toString('base64url')}.${crypto.scryptSync(pin, s, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 2 ** 26 }).toString('base64url')}`; };

test('addresses: https everywhere, plain http only at home', () => {
  assert.deepEqual(candidates('famnet.example.com'), ['https://famnet.example.com']); assert.deepEqual(candidates(' https://Famnet.example.com/admin#/x '), ['https://famnet.example.com']);
  assert.deepEqual(candidates('192.168.1.20:8080'), ['http://192.168.1.20:8080', 'https://192.168.1.20:8080']); assert.deepEqual(candidates('cat.lan'), ['https://cat.lan', 'http://cat.lan']); assert.deepEqual(candidates('http://[fd00::5]:8080'), ['http://[fd00::5]:8080']);
  for (const x of ['http://famnet.example.com', 'http://8.8.8.8', 'http://172.32.0.1', 'http://10.0.0.1.evil.com', 'file:///etc/passwd', 'javascript:alert(1)', '', 'a b', 'https://u:p@x.com', 'https://']) assert.throws(() => candidates(x), undefined, x);
  assert.ok(newer('0.3', '0.2') && newer('1.0', '0.9') && !newer('0.2', '0.2') && !newer('0.9', '1.0'));
});
test('the PIN: works offline, slows guessing down, and a restart does not help', (t) => {
  const dir = tmp(t), s = makeStore(dir), t0 = 1e12; s.set({ pin: hash('246810') }); assert.equal(fs.statSync(path.join(dir, 'famnet.json')).mode & 0o777, 0o600);
  assert.equal(s.checkPin('246810', t0).ok, true); for (let i = 0; i < 4; i++) assert.deepEqual(s.checkPin('000000', t0), { ok: false, wait: 0 });
  assert.deepEqual(s.checkPin('000000', t0), { ok: false, wait: 30 }); assert.deepEqual(makeStore(dir).checkPin('246810', t0 + 1000), { ok: false, wait: 29 }, 'even the right PIN waits, after a restart too');
  assert.deepEqual(s.checkPin('1', t0 + 31_000), { ok: false, wait: 60 }); let now = t0 + 31_000; for (let i = 0; i < 8; i++) { now += 16 * 60_000; assert.ok(s.checkPin('1', now).wait <= 900); }
  assert.ok(s.wait(now - 9e9) <= 900, 'a clock set back cannot lock a parent out for days'); assert.equal(s.checkPin('246810', now + 9e6).ok, true); assert.equal(s.wait(now), 0);
  const none = makeStore(tmp(t)); assert.equal(none.checkPin('').ok, false); none.set({ pin: '.' }); assert.equal(none.checkPin('').ok, false);
});
test('Wi-Fi: odd names are read right, and passwords stay out of the arguments', async (t) => {
  const dir = tmp(t), log = path.join(dir, 'log'); assert.deepEqual(sys.fields('*:70:WPA2:Cat\\: 5\\\\G'), ['*', '70', 'WPA2', 'Cat: 5\\G']);
  fs.writeFileSync(path.join(dir, 'nmcli'), `#!/bin/sh\necho "$@" >> ${log}\ncase "$*" in *list*) printf ' :40:WPA2:Home\\n*:80:WPA2:Home\\n :60:--:Cafe\\\\: free\\n :90::\\n :20:WPA2 802.1X:Work\\n';; *--ask*) read p; [ "$p" = "good pass" ] || { echo "Secrets were required" >&2; exit 4; };; esac\n`, { mode: 0o755 });
  const old = process.env.PATH; process.env.PATH = `${dir}:${old}`; t.after(() => (process.env.PATH = old));
  assert.deepEqual((await sys.wifiList()).map((n) => [n.ssid, n.on, n.signal, n.locked, n.work]), [['Home', true, 80, true, false], ['Cafe: free', false, 60, false, false], ['Work', false, 20, true, true]]);
  await sys.wifiJoin('Home', 'good pass'); await assert.rejects(sys.wifiJoin('Home', 'nope nope'), /password didn't work/); assert.doesNotMatch(fs.readFileSync(log, 'utf8'), /good pass|nope/);
  assert.match(await sys.portalCheck('https://famnet.example.com'), /^http:\/\//);
});
test('updates install only the exact file the server vouches for', async (t) => {
  const dir = path.join(tmp(t), 'u'), body = Buffer.from('package'.repeat(1000)), want = { size: body.length, sha256: crypto.createHash('sha256').update(body).digest('hex') }, ran = []; let there;
  const exec = async (c, a) => { ran.push([c, ...a]); there = fs.readFileSync(a.at(-1)).equals(body); return { code: 0, err: '' }; }, up = (b, o = {}) => sys.update({ body: b, want, name: 'famnet-0.3.x86_64.rpm', dir, kind: 'rpm', exec, ...o });
  assert.deepEqual(await up([body.subarray(0, 10), body.subarray(10)]), { restart: false }); assert.deepEqual(ran[0].slice(0, 4), ['pkexec', 'dnf', 'install', '-y']); assert.ok(there); assert.ok(!fs.existsSync(dir));
  for (const b of [[body.subarray(1)], [body, Buffer.from('x')], [Buffer.alloc(body.length)], []]) await assert.rejects(up(b), /didn't match/); assert.equal(ran.length, 1, 'nothing else was ever installed');
  await assert.rejects(up([body], { exec: async () => ({ code: 126, err: '' }) }), /admin password/); assert.deepEqual(await up([body], { kind: 'ostree' }), { restart: true });
});
