const { app, BrowserWindow, session, Menu } = require('electron');
const SERVER = process.env.FAMNET_URL, OPEN = process.env.UNFILTERED === '1'; // UNFILTERED: control run for tests only
const allowed = require('./filter.cjs')(SERVER);
const blocked = []; const no = (why, u) => { blocked.push(`${why} ${u}`); };
app.enableSandbox();
if (!OPEN) {
  // Second lock, below webRequest: covers DNS prefetch, preconnect and WebRTC, which webRequest never sees.
  app.commandLine.appendSwitch('host-resolver-rules', `MAP * ~NOTFOUND, EXCLUDE ${new URL(SERVER).hostname}`);
  app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
}
if (process.env.SPEECH === '1') app.commandLine.appendSwitch('enable-speech-dispatcher');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
Menu.setApplicationMenu(null);
app.on('web-contents-created', (_, wc) => {
  if (OPEN) return;
  for (const ev of ['will-navigate', 'will-frame-navigate', 'will-redirect']) wc.on(ev, (e) => { if (!allowed(e.url, { navigation: true })) { e.preventDefault(); no(ev, e.url); } });
  wc.setWindowOpenHandler(({ url }) => (no('window.open', url), { action: 'deny' }));
  wc.on('will-attach-webview', (e) => e.preventDefault());
  wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
});
app.whenReady().then(async () => {
  const ses = session.fromPartition('persist:famnet');
  ses.webRequest.onBeforeRequest((d, cb) => { const ok = OPEN || allowed(d.url, { navigation: false }); if (!ok) no(d.resourceType, d.url); cb({ cancel: !ok }); });
  // Page and in-frame requests alike: the token only ever goes to the one server.
  ses.webRequest.onBeforeSendHeaders((d, cb) => cb({ requestHeaders: allowed(d.url) ? { ...d.requestHeaders, 'X-FamNet-Device': 'spike-token' } : d.requestHeaders }));
  if (!OPEN) {
    ses.setSpellCheckerEnabled(false); // otherwise Chromium fetches dictionaries from Google
    ses.setPermissionRequestHandler((_, p, cb) => (no('permission', p), cb(p === 'fullscreen')));
    ses.setPermissionCheckHandler((_, p) => p === 'fullscreen');
    ses.on('will-download', (e, item) => { e.preventDefault(); no('download', item.getFilename()); });
  }
  const win = new BrowserWindow({ width: 1000, height: 700, kiosk: process.env.KIOSK === '1', webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false, webviewTag: false } });
  win.webContents.on('did-fail-load', (_, code, desc, url) => console.log('FAILLOAD', code, desc, url));
  await win.loadURL(SERVER + (process.env.START || '/')).catch(() => {});
  if (process.env.EXIT_AFTER) setTimeout(async () => {
    console.log('TOP ' + win.webContents.getURL());
    const f = win.webContents.mainFrame.framesInSubtree.find((x) => x.url.includes('/c/'));
    const js = "document.getElementById('r')?.textContent";
    console.log('RESULT ' + await (f || win.webContents.mainFrame).executeJavaScript(js).catch(String));
    console.log('BLOCKED ' + JSON.stringify([...new Set(blocked)])); app.exit(0);
  }, +process.env.EXIT_AFTER);
});
