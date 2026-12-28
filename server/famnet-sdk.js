// Injected first into every content page. State is inlined so localStorage reads can stay synchronous.
(() => {
  // CSP cannot block WebRTC in Chromium. This only slows a page down; the FamNet client is the real lock.
  for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection']) Object.defineProperty(window, k, { value: undefined });
  const send = (m) => parent.postMessage({ famnet: 1, ...m }, '*');
  const pending = new Map(); let n = 0;
  const call = (type, args) => new Promise((ok, no) => { const rid = ++n; pending.set(rid, { ok, no }); send({ type, rid, ...args }); });
  const pauseFns = [], theme = /*THEME*/{};
  addEventListener('message', (e) => {
    if (e.source !== parent || !e.data?.famnet) return;
    if (e.data.type === 'pause') return pauseFns.forEach((f) => f());
    const p = pending.get(e.data.rid); if (!p) return;
    pending.delete(e.data.rid); e.data.error ? p.no(new Error(e.data.error)) : p.ok(e.data.value);
  });
  window.famnet = {
    save: (key, value) => call('save', { key, value }),
    load: (key) => call('load', { key }),
    /** Puts a picture in My Stuff. Takes a canvas or a data: address. Use the same `slot` to update the same piece. */
    saveImage: (pic, o = {}) => call('image', { image: typeof pic === 'string' ? pic : pic.toDataURL('image/png'), title: o.title, slot: o.slot }),
    /** The slot of the piece a kid opened from My Stuff, or null. */
    opened: new URLSearchParams(location.hash.slice(1)).get('art'),
    /** Runs when time is nearly up or the kid leaves. Save here; there is about a second. */
    onPause: (f) => pauseFns.push(f),
    getTheme: () => ({ ...theme }),
  };
  const base = document.currentScript.src.replace(/__famnet\.js$/, '');
  // Ruffle keys saves by movie URL, and ours holds a signature that changes every launch. Swap in a fixed name.
  const signed = new URL(base).pathname.replace(/\/$/, '');
  const norm = (k) => String(k).replaceAll(signed, '/content');
  const shim = (initial, persist) => {
    const m = new Map(Object.entries(initial));
    const api = {
      getItem: (k) => m.get(norm(k)) ?? null,
      setItem: (k, v) => { k = norm(k); m.set(String(k), String(v)); persist && send({ type: 'store', key: String(k), value: String(v) }); },
      removeItem: (k) => { k = norm(k); m.delete(String(k)); persist && send({ type: 'store', key: String(k), value: null }); },
      clear: () => { for (const k of [...m.keys()]) api.removeItem(k); },
      key: (i) => [...m.keys()][i] ?? null,
    };
    return new Proxy(api, {
      get: (t, k) => k === 'length' ? m.size : typeof k === 'string' && !(k in t) ? m.get(norm(k)) : t[k],
      set: (t, k, v) => (t.setItem(k, v), true),
      deleteProperty: (t, k) => (t.removeItem(k), true),
      ownKeys: () => [...m.keys()],
      getOwnPropertyDescriptor: (t, k) => m.has(norm(k)) ? { value: m.get(norm(k)), enumerable: true, configurable: true, writable: true } : undefined,
    });
  };
  Object.defineProperty(window, 'localStorage', { value: shim(/*STATE*/{}, true) });
  Object.defineProperty(window, 'sessionStorage', { value: shim({}, false) });
  // Ask the portal to follow links, so each page gets its own portal history entry.
  // Pages that set location.href instead still get native Back, but refresh returns to the last portal-known page.
  addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    // The web outside FamNet: say so kindly instead of showing a broken page.
    if (a && !e.defaultPrevented && /^(https?|ftp|mailto|geo|tel):/.test(a.href) && !a.href.startsWith(base)) { e.preventDefault(); return send({ type: 'outside' }); }
    if (a && a.target) a.target = '';
    if (!a || e.defaultPrevented || a.target || a.hasAttribute('download') || !a.href.startsWith(base)) return;
    if (a.href.split('#')[0] === location.href.split('#')[0]) return; // same page, just an anchor
    e.preventDefault(); send({ type: 'go', path: a.href.slice(base.length) });
  });
})();
