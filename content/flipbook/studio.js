// Shared by the Studio tools. Each tool ships its own copy, because an item can only reach its own folder.
// The copies must match content/.kit/studio.js. A test checks this.
const kit = (() => {
  const css = document.createElement('style');
  css.textContent = `
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;overscroll-behavior:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;font:600 16px system-ui,sans-serif;color:#241a4d}
body{display:flex;flex-direction:column;align-items:center;gap:12px;padding:12px 12px max(12px,env(safe-area-inset-bottom))}
.stage{flex:1;min-height:0;width:100%;display:grid;place-items:center;position:relative}
.bar{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;max-width:100%}
.set{display:flex;flex-wrap:wrap;justify-content:center;gap:4px;padding:7px;background:#fff;border-radius:22px;box-shadow:0 6px 20px rgba(20,10,60,.22)}
button{min-width:46px;height:46px;border:0;padding:0;border-radius:15px;background:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;color:inherit;font:inherit;transition:background .12s,scale .12s}
button:hover{background:#f1edfd}button:active{scale:.93}button:focus-visible{outline:3px solid #6c55d8;outline-offset:1px}button[aria-pressed=true]{background:#e0d8fc}button:disabled{opacity:.35;cursor:default}
button svg{width:27px;height:27px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.c i{width:29px;height:29px;border-radius:50%;box-shadow:inset 0 0 0 1.5px rgba(0,0,0,.14);transition:scale .15s}.c[aria-pressed=true]{background:none}.c[aria-pressed=true] i{scale:1.18;outline:3px solid #241a4d;outline-offset:2px}
.keep{background:#6c55d8;color:#fff;padding:0 18px 0 13px}.keep:hover{background:#5a43c4}
.say{position:fixed;z-index:9;left:50%;top:18px;translate:-50% 0;display:flex;align-items:center;gap:14px;padding:12px 20px;border-radius:99px;background:#241a4d;color:#fff;box-shadow:0 8px 26px rgba(20,10,60,.4);animation:say .3s cubic-bezier(.2,1.4,.5,1)}.say button{height:36px;padding:0 14px;background:#fff;color:#241a4d;border-radius:99px}
@keyframes say{from{opacity:0;translate:-50% -20px}}
@media(max-width:620px){body{gap:8px;padding:8px 8px max(8px,env(safe-area-inset-bottom))}button{min-width:40px;height:42px}.set{gap:2px;padding:5px;border-radius:18px}.bar{gap:7px}.c i{width:25px;height:25px}.keep{padding:0 13px 0 9px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
  document.head.append(css);
  const I = {
    undo: '<path d="M8 5 4 9l4 4"/><path d="M4 9h10a5.5 5.5 0 0 1 0 11H9"/>', fresh: '<path d="M6 3.5h8l5 5v12H6z"/><path d="M12.5 11v6M9.500 14h6"/>', keep: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z"/>',
    pen: '<path d="M14.800 4.600a2.200 2.200 0 0 1 3.100 0l1.500 1.500a2.200 2.200 0 0 1 0 3.100L9 19.600l-5.300.7.700-5.300z"/>', erase: '<path d="m13 5 6.500 6.500-7 7H8.500L4 14z"/><path d="m8.500 9.500 6.500 6.500M12 20h8"/>', fill: '<path d="m10 4 8 8-6.500 6.500a2 2 0 0 1-2.800 0L4 13.800a2 2 0 0 1 0-2.800z"/><path d="M3.500 12H18M20.500 15.500s-1.500 2-1.500 3a1.500 1.500 0 0 0 3 0c0-1-1.500-3-1.500-3z"/>',
    play: '<path d="M8 5v14l11-7z" fill="currentColor"/>', stop: '<rect x="6.500" y="6.500" width="11" height="11" rx="2" fill="currentColor"/>', mirror: '<path d="M12 3v18" stroke-dasharray="2 3.500"/><path d="M8.500 7v10L3 17zM15.500 7v10l5.500 0z"/>', plus: '<path d="M12 5v14M5 12h14"/>', copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="2"/><path d="M15.500 5.500v-1h-11v11h1"/>', bin: '<path d="M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
  let box; const say = (text, act, run) => { box?.remove(); box = document.createElement('div'); box.className = 'say'; box.setAttribute('role', 'status'); box.textContent = text; if (act) { const b = document.createElement('button'); b.textContent = act; b.onclick = () => { box.remove(); run(); }; box.append(b); } document.body.append(box); const mine = box; setTimeout(() => mine.remove(), act ? 7000 : 2600); };
  /** A row of buttons where one is chosen. */
  const pick = (el, values, now, set, html, label, cls = '') => { const all = values.map((v, i) => { const b = document.createElement('button'); b.className = cls; b.innerHTML = html(v, i); b.setAttribute('aria-label', label(v, i)); b.title = label(v, i); b.onclick = () => { show(v); set(v); }; el.append(b); return b; }); const show = (v) => all.forEach((b, i) => b.setAttribute('aria-pressed', values[i] === v)); show(now); return show; };
  const act = (el, name, label, run, text = '') => { const b = document.createElement('button'); b.innerHTML = icon(name) + text; b.setAttribute('aria-label', label); b.title = label; b.onclick = run; if (name === 'keep') b.className = 'keep'; el.append(b); return b; };
  /** Saving. Work in progress is kept by itself; "Keep" puts a picture in My Stuff that opens again for more. */
  const work = ({ title, get, set, empty, picture }) => {
    let slot = window.famnet?.opened ?? null, dirty = false, busy = false, touched = false;
    const store = async () => { if (!dirty || !window.famnet) return; dirty = false; try { await famnet.save('now', { slot, data: get() }); } catch { dirty = true; } };
    (async () => { const f = window.famnet; if (!f) return; const kept = slot ? await f.load(`art-${slot}`).catch(() => null) : null, now = await f.load('now').catch(() => null); if (touched) return; if (kept) set(kept); else { slot = null; if (now?.data) { slot = now.slot ?? null; set(now.data); } } })();
    setInterval(store, 4000); window.famnet?.onPause(store); document.addEventListener('visibilitychange', store);
    return {
      changed() { dirty = touched = true; },
      async keep() {
        if (busy) return; if (empty()) return say('Make something first!'); busy = true;
        try { const s = (slot ??= Math.random().toString(36).slice(2, 12)); await window.famnet?.save(`art-${s}`, get()); await window.famnet?.saveImage(picture(), { title, slot: s }); dirty = true; store(); say('It’s in My Stuff!'); } catch (e) { say(e.message || 'That didn’t save. Try again.'); } busy = false;
      },
      fresh() { if (empty()) return; const old = get(), was = slot; slot = null; set(null); dirty = touched = true; say('New page', 'Bring it back', () => { slot = was; set(old); dirty = true; }); },
    };
  };
  return { icon, say, pick, act, work, $: (s) => document.querySelector(s) };
})();
