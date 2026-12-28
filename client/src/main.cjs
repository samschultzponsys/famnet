// FamNet for Linux laptops. It shows one web address, the family's own server, and refuses everything else.
const { app, BrowserWindow, WebContentsView, session, Menu, net, ipcMain } = require('electron');
const path = require('node:path'), fs = require('node:fs'), { pathToFileURL } = require('node:url');
const makeFilter = require('./filter.cjs'), { candidates, newer } = require('./address.cjs'), sys = require('./system.cjs'), store = require('./store.cjs')(app.getPath('userData'));
const VERSION = app.getVersion().replace(/\.0$/, ''), SESSION = process.argv.includes('--locked'); // SESSION: started from the login screen as "FamNet (locked)"
const saved = store.get(), next = saved.next; if (next) store.set({ next: null });
const mode = !saved.server || !saved.token || next === 'setup' ? 'setup' : next === 'hotel' ? 'hotel' : 'normal';
const allowed = mode === 'normal' ? makeFilter(saved.server) : () => false;
const isLocked = () => SESSION || !!store.get().options?.locked;

// Under Wayland a program can't keep itself in front. In locked mode, go through X11, where it can.
const viaX11 = !SESSION && isLocked() && process.env.WAYLAND_DISPLAY && process.env.DISPLAY && !app.commandLine.hasSwitch('ozone-platform');
if (viaX11) { app.relaunch({ args: [...process.argv.slice(1), '--ozone-platform=x11'] }); app.exit(0); }
if (!viaX11 && !app.requestSingleInstanceLock()) app.exit(SESSION ? 75 : 0); // in the locked session 0 would mean "a parent signed out", so try again instead

app.enableSandbox(); Menu.setApplicationMenu(null);
// A second lock below the request filter. It covers what the filter never sees: DNS prefetch, preconnect and WebRTC.
// Setup and hotel sign-in have to reach unknown addresses, so there it only stops Chromium fetching spelling dictionaries from Google.
app.commandLine.appendSwitch('host-resolver-rules', mode === 'normal' ? `MAP * ~NOTFOUND, EXCLUDE ${new URL(saved.server).hostname}` : 'MAP *.gvt1.com ~NOTFOUND');
app.commandLine.appendSwitch('no-proxy-server'); // a proxy would look names up itself and skip that list
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('enable-speech-dispatcher');

const SHELL = pathToFileURL(path.join(__dirname, 'shell', 'shell.html')).href;
let win, shell, ses, hotelView = null, view = null, leaving = false, installing = false, parentOk = false, okTimer, pageBad = null, info = null, busy = null;
const wantsParent = (u) => { try { const x = new URL(u); return allowed(u, { navigation: true }) && x.pathname === '/__parent'; } catch { return false; } };

function restart(to = null) { leaving = true; store.set({ next: to }); if (SESSION) return app.exit(75); app.relaunch(); app.exit(0); }
function quit() { leaving = true; app.exit(0); }

// --- the parents' screens: our own local page, in its own box, laid over FamNet
const facts = () => { const s = store.get(), up = info?.update; return { view, session: SESSION, locked: isLocked(), first: !s.pin, name: s.name ?? '', host: s.server ? new URL(s.server).host : '', version: VERSION, wait: store.wait(), bad: pageBad, busy, update: up && newer(up.version, VERSION) ? { version: up.version, notes: up.notes ?? '' } : null, changelog: view === 'parent' ? read('../CHANGELOG.md') : '' }; };
const read = (f) => { try { return fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch { return ''; } };
const tell = () => shell?.webContents.send('facts', facts());
function layout() { if (!win) return; const { width, height } = win.getContentBounds(); shell.setBounds({ x: 0, y: 0, width, height: view === 'hotel' ? Math.min(72, height) : height }); hotelView?.setBounds({ x: 0, y: 72, width, height: Math.max(0, height - 72) }); }
function show(v) {
  view = v; if (v !== 'parent') { parentOk = false; clearTimeout(okTimer); }
  if (v) { win.contentView.addChildView(shell); layout(); tell(); if (v !== 'hotel') shell.webContents.focus(); } else { tell(); win.contentView.removeChildView(shell); win.webContents.focus(); }
  win.webContents.setAudioMuted(!!v);
}
const rest = () => show(mode === 'setup' ? 'setup' : mode === 'hotel' ? 'hotel' : pageBad ?? null);
function openParent() { if (view !== 'pin' && view !== 'parent' && view !== 'setup' && view !== 'hotel') show('pin'); }
function stayOk() { parentOk = true; clearTimeout(okTimer); okTimer = setTimeout(rest, 5 * 60_000); }

const text = (x, max) => { if (typeof x !== 'string' || !x || x.length > max || /[\0\r\n]/.test(x)) throw new Error('Something is missing.'); return x; };
const needOk = () => { if (!parentOk && !(mode === 'setup' && !store.get().pin)) throw new Error('Type the parent PIN first.'); if (parentOk) stayOk(); };
const actions = {
  facts,
  retry: () => load(),
  back: () => rest(),
  open: () => openParent(),
  pin: ({ pin }) => { if (view !== 'pin') throw new Error('Not now.'); const r = store.checkPin(text(pin, 12)); if (r.ok) { if (pageBad === 'removed') restart('setup'); else { stayOk(); show('parent'); } } return r; },
  quit: () => { needOk(); quit(); },
  off: async () => { if (view !== 'pin') needOk(); const r = await sys.run('systemctl', ['poweroff']); if (r.code) throw new Error("Linux didn't allow that. Hold the power button instead."); },
  change: () => { needOk(); restart('setup'); },
  hotel: () => { needOk(); restart('hotel'); },
  hotelDone: () => { if (mode === 'hotel') restart(); },
  cancel: () => { if (mode === 'setup' && store.get().token) restart(); },
  wifi: () => { needOk(); return sys.wifiList(); },
  join: ({ ssid, password }) => { needOk(); return sys.wifiJoin(text(ssid, 64), password ? text(password, 128) : ''); },
  connect: ({ address, code }) => connect(text(address, 300), text(code, 40)),
  update: () => { needOk(); return update(); },
};
ipcMain.handle('shell', async (e, name, arg) => {
  if (e.senderFrame !== shell.webContents.mainFrame || e.senderFrame.url !== SHELL || !Object.hasOwn(actions, name)) return { error: 'No.' };
  try { return { value: await actions[name](arg && typeof arg === 'object' ? arg : {}) }; } catch (x) { return { error: x.message }; }
});

async function connect(address, code) {
  if (mode !== 'setup') throw new Error('Not now.');
  let server = null, why = null;
  for (const c of candidates(address)) { try { const r = await net.fetch(`${c}/healthz`, { signal: AbortSignal.timeout(8000), cache: 'no-store', redirect: 'error' }); if (r.ok && (await r.json()).ok === true) { server = c; break; } } catch (e) { if (/ERR_CERT/.test(e.message)) why = "That server's security certificate was refused. Check the address, and that this laptop's date is right."; } }
  if (!server) throw new Error(why ?? "FamNet didn't answer at that address. Check it, and check the Wi-Fi.");
  const r = await net.fetch(`${server}/api/public/enroll`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, client: true }), signal: AbortSignal.timeout(10_000) }), d = await r.json().catch(() => ({}));
  if (!r.ok || typeof d.token !== 'string') throw new Error(d.error ?? "The server didn't accept that code.");
  const a = await net.fetch(`${server}/api/device/app`, { headers: { 'x-famnet-device': d.token }, signal: AbortSignal.timeout(10_000) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (!a?.pin) throw new Error('The connection dropped partway. Make a new code and try again.');
  store.set({ server, token: d.token, name: String(a.name), options: a.options, pin: a.pin, fails: null }); setTimeout(() => restart(), 50);
}

async function update() {
  const u = info?.update; if (!u || !newer(u.version, VERSION)) throw new Error('This is already the newest version.');
  if (SESSION) throw new Error("Updates need this laptop's admin password. Sign in to the normal desktop and update from there.");
  const kind = sys.flavor(), name = Object.keys(u.files).find((f) => /^famnet[-_][\d.]+[._](x86_64\.rpm|amd64\.deb)$/.test(f) && f.endsWith(kind === 'deb' ? '.deb' : '.rpm')), want = u.files[name];
  if (!want || installing) throw new Error("There's no package for this laptop."); installing = true;
  try {
    const r = await ses.fetch(`${saved.server}/api/device/app/package/${name}`, { headers: { 'x-famnet-device': saved.token } }); if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? "The download didn't start.");
    let last = 0; busy = 0; const done = await sys.update({ body: r.body, want, name, dir: path.join(app.getPath('temp'), `famnet-update-${process.pid}`), kind, progress: (p) => { stayOk(); if (p - last > 0.01 || p === 1) { busy = last = p; tell(); if (p === 1) apply(); } } });
    if (done.restart) return 'Installed. Restart the laptop to finish.'; setTimeout(() => restart(), 1200); return 'Installed. FamNet is starting again.';
  } finally { installing = false; busy = null; apply(); tell(); }
}

// --- the window
function apply() {
  const o = store.get().options ?? {}, lock = isLocked(), front = lock && !SESSION && !(installing && busy === 1); // step back while Linux asks for its password
  win.setKiosk(lock && !(installing && busy === 1)); if (!lock) win.setFullScreen(!!o.fullscreen);
  win.setAlwaysOnTop(front, 'screen-saver'); win.setMinimizable(!lock); win.setSkipTaskbar(lock); win.setVisibleOnAllWorkspaces(lock);
}
let hadStartup = null;
async function poll() {
  if (mode !== 'normal') return;
  let r; try { r = await ses.fetch(`${saved.server}/api/device/app`, { headers: { 'x-famnet-app': `${VERSION} linux`, 'x-famnet-device': saved.token }, cache: 'no-store', signal: AbortSignal.timeout(8000) }); } catch { return; }
  const d = await r.json().catch(() => null); if (!d) return;
  if (r.status === 401) { if (pageBad !== 'removed') { pageBad = 'removed'; if (view !== 'pin' && view !== 'parent') show('removed'); } return; }
  if (!r.ok || typeof d.pin !== 'string') return;
  const was = JSON.stringify(store.get().options), hadUpdate = info?.update?.version; info = d; const options = { startup: !!d.options?.startup, fullscreen: !!d.options?.fullscreen, locked: !!d.options?.locked };
  if (was !== JSON.stringify(options) || store.get().pin !== d.pin || store.get().name !== d.name) store.set({ options, pin: d.pin, name: String(d.name) });
  if (was !== JSON.stringify(options)) apply(); if (hadStartup !== options.startup) sys.startup((hadStartup = options.startup)); if (view === 'parent' && hadUpdate !== d.update?.version) tell();
  if (pageBad) load();
}
function load() { if (mode === 'normal') win.webContents.loadURL(`${saved.server}/`).catch(() => {}); }
function bad(kind) { pageBad = kind; if (view !== 'pin' && view !== 'parent') show(kind); else tell(); }

// Keys that close, open or inspect windows. Desktop shortcuts such as Super belong to the desktop and never reach us.
const escapeKey = (i) => { const k = i.key.toLowerCase(); return (i.alt && (k === 'f4' || k === 'tab' || k === ' ')) || k === 'f11' || k === 'f12' || ((i.control || i.meta) && ['w', 'q', 'n', 't', 'o', 's', 'p', 'u', 'tab', 'f4'].includes(k)) || (i.control && i.shift && ['i', 'j', 'c'].includes(k)); };
app.on('web-contents-created', (_, wc) => {
  wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); wc.on('will-attach-webview', (e) => e.preventDefault()); wc.on('will-prevent-unload', (e) => e.preventDefault());
  wc.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && escapeKey(i) && (isLocked() || i.key !== 'F4')) { e.preventDefault(); if (i.key === 'F4' && isLocked()) openParent(); } });
  wc.setWindowOpenHandler(({ url }) => { if (hotelView?.webContents === wc && /^https?:/.test(url)) wc.loadURL(url).catch(() => {}); return { action: 'deny' }; });
  for (const ev of ['will-navigate', 'will-frame-navigate', 'will-redirect']) wc.on(ev, (e) => {
    if (hotelView?.webContents === wc) { if (!/^https?:/.test(e.url)) e.preventDefault(); return; }
    if (e.isMainFrame !== false && wc === win?.webContents && wantsParent(e.url)) { e.preventDefault(); openParent(); return; }
    if (!allowed(e.url, { navigation: true })) e.preventDefault();
  });
});
function harden(s, canFullscreen) {
  s.setSpellCheckerEnabled(false); // or Chromium downloads dictionaries
  s.setPermissionRequestHandler((_, p, cb) => cb(canFullscreen && p === 'fullscreen')); s.setPermissionCheckHandler((_, p) => canFullscreen && p === 'fullscreen'); s.setDevicePermissionHandler(() => false);
  s.on('will-download', (e) => e.preventDefault());
}
const box = (s, more = {}) => ({ session: s, sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false, webviewTag: false, spellcheck: false, ...more });

app.whenReady().then(async () => {
  if (leaving || viaX11) return;
  // Logging out and shutting down must never hang on us. Chromium puts its own handlers in while starting, so ours go in after.
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, quit);
  harden(session.defaultSession, false); ses = session.fromPartition('persist:famnet'); harden(ses, true);
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !allowed(d.url) }));
  // The laptop's token goes only to the family's server, and only with requests from FamNet itself. Games and sites inside it never carry it.
  ses.webRequest.onBeforeSendHeaders((d, cb) => { const own = d.resourceType === 'mainFrame' || (d.frame && !d.frame.parent), h = d.requestHeaders; cb({ requestHeaders: own && allowed(d.url) ? { ...h, 'x-famnet-device': saved.token } : h }); });
  const local = session.fromPartition('shell'); harden(local, false); local.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !d.url.startsWith(SHELL.slice(0, SHELL.lastIndexOf('/') + 1)) && !d.url.startsWith('data:') }));

  win = new BrowserWindow({ width: 1280, height: 820, minWidth: 380, minHeight: 480, show: false, title: 'FamNet', backgroundColor: '#10182f', icon: path.join(__dirname, 'shell', 'icon.png'), webPreferences: box(ses) });
  shell = new WebContentsView({ webPreferences: box(local, { preload: path.join(__dirname, 'shell', 'preload.cjs') }) }); shell.setBackgroundColor('#00000000');
  win.on('page-title-updated', (e) => e.preventDefault()); win.on('resize', layout);
  win.on('close', (e) => { if (!leaving && isLocked()) { e.preventDefault(); openParent(); } else if (!leaving) quit(); });
  win.on('minimize', () => isLocked() && win.restore()); win.on('leave-full-screen', () => setTimeout(() => !leaving && (isLocked() || store.get().options?.fullscreen) && apply(), 100));
  win.on('blur', () => { if (isLocked() && !SESSION && !installing) setTimeout(() => { if (!leaving && !win.isFocused()) { win.moveTop(); win.focus(); } }, 150); });
  app.on('second-instance', () => { if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
  app.on('before-quit', (e) => { if (isLocked() && !leaving) e.preventDefault(); });

  const page = win.webContents;
  page.on('did-fail-load', (_, code, __, ___, main) => { if (main && code !== -3) bad(code <= -200 && code > -220 ? 'cert' : 'offline'); });
  page.on('did-navigate', (_, __, status) => { if (status >= 500) bad('offline'); else if (pageBad && pageBad !== 'removed') { pageBad = null; if (view === 'offline' || view === 'cert') show(null); } else if (pageBad === 'removed' && status < 400) poll2(); });
  page.on('render-process-gone', () => setTimeout(load, 1000)); shell.webContents.on('render-process-gone', () => shell.webContents.loadURL(SHELL));
  await shell.webContents.loadURL(SHELL); apply(); if (mode === 'normal') sys.startup((hadStartup = !!saved.options?.startup)); rest(); win.show();
  if (mode === 'normal') { load(); poll(); setInterval(poll, 20_000); setInterval(() => pageBad && poll(), 4000); }
  if (mode === 'hotel') hotel();
});
async function poll2() { const r = await ses.fetch(`${saved.server}/api/device/app`, { headers: { 'x-famnet-device': saved.token }, cache: 'no-store' }).catch(() => null); if (r?.ok) { pageBad = null; if (view === 'removed') show(null); } }

// --- hotel Wi-Fi: a plain, forgetful browser with no FamNet sign-in in it. It ends by itself as soon as FamNet answers.
async function hotel() {
  const s = session.fromPartition('hotel'); harden(s, false); s.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(https?|wss?|data|blob):/.test(d.url) }));
  const reach = async () => { try { const r = await s.fetch(`${saved.server}/healthz`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000) }); return r.ok && (await r.json()).ok === true; } catch { return false; } };
  setTimeout(() => restart(), 10 * 60_000);
  hotelView = new WebContentsView({ webPreferences: box(s) }); win.contentView.addChildView(hotelView); show('hotel');
  hotelView.webContents.loadURL(await sys.portalCheck(saved.server)).catch(() => {});
  const again = async () => { if (await reach()) restart(); else setTimeout(again, 4000); }; setTimeout(again, 1500);
}
