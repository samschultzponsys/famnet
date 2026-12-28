// The parents' screens. Text from outside (network names, notes, errors) only ever goes in as text, never as HTML.
const m = document.getElementById('m'); let F = {}, sub = null, pin = '', note = '', tick;
const I = { back: 'M15 5l-7 7 7 7', leave: 'M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9', wifi: 'M3 9a14 14 0 0 1 18 0M6 12.500a9 9 0 0 1 12 0M9 16a4.5 4.5 0 0 1 6 0M12 19.500h.01', bed: 'M3 18V6M3 15h18v3M21 15v-2a3 3 0 0 0-3-3h-7v5M7 11.500h.01', server: 'M4 5h16v6H4zM4 13h16v6H4zM8 8h.01M8 16h.01', off: 'M12 3v9M7 6.500a8 8 0 1 0 10 0', del: 'M9 6h11v12H9l-6-6zM12.5 9.500l5 5M17.5 9.500l-5 5', go: 'M5 12.500l4.5 4.500L19 7.5', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', up: 'M12 4v11M7.5 10.5 12 15l4.5-4.500M5 19h14' };
const el = (tag, o = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(o)) if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (typeof v === 'boolean') e[k] = v; else e.setAttribute(k, v); e.append(...kids.flat().filter((x) => x != null && x !== false)); return e; };
const icon = (n) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', I[n]); s.append(p); return s; };
const logo = () => el('img', { class: 'logo', src: 'logo.svg', alt: '' }), btn = (t, f, c = '') => el('button', { class: `btn ${c}`, type: 'button', onclick: f }, t);
const call = async (n, a) => { const r = await famnet.call(n, a); if (r.error) throw new Error(r.error); return r.value; };
const mins = (s) => (s > 90 ? `${Math.ceil(s / 60)} minutes` : `${s} seconds`);
const put = (cls, ...x) => { document.body.className = cls; m.replaceChildren(...x.flat().filter(Boolean)); };
const go = (s) => { sub = s; note = ''; draw(); };

const V = {
  setup() {
    const err = el('p', { class: 'err', role: 'alert' }), a = el('input', { placeholder: 'famnet.example.com', autocomplete: 'off', spellcheck: 'false', required: true, value: F.host ? '' : '' }), c = el('input', { placeholder: '123 456', autocomplete: 'off', inputmode: 'numeric', required: true }), b = el('button', { class: 'btn pri' }, 'Connect');
    const f = el('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); err.textContent = ''; b.disabled = true; b.textContent = 'Connecting…'; try { await call('connect', { address: a.value, code: c.value }); b.textContent = 'Connected'; } catch (x) { err.textContent = x.message; b.disabled = false; b.textContent = 'Connect'; } } },
      logo(), el('div', {}, el('h1', {}, F.first ? 'Set up this laptop' : 'Change the server or code'), el('p', { class: 'soft' }, 'In FamNet Admin, open Devices and press Add a device. It shows the address and a code.')), el('label', {}, 'Address', a), el('label', {}, 'Code', c), err,
      el('div', { class: 'row' }, !F.first && btn('Cancel', () => call('cancel')), b), F.first && el('div', { class: 'row' }, el('button', { class: 'link', type: 'button', onclick: () => go('wifi') }, 'Join a Wi-Fi'), el('button', { class: 'link', type: 'button', onclick: () => call('quit') }, F.session ? 'Sign out' : 'Close')));
    put('', f); a.focus();
  },
  pin() {
    clearInterval(tick); const dots = el('div', { class: 'dots', 'aria-hidden': 'true' }), msg = el('p', { class: 'err', role: 'alert' }, note), keys = el('div', { class: 'keys' }); let until = Date.now() + (F.wait || 0) * 1000, checking = false;
    const paint = () => { const left = Math.ceil((until - Date.now()) / 1000); dots.replaceChildren(...Array.from({ length: Math.max(6, pin.length) }, (_, i) => el('i', { class: i < pin.length ? 'on' : '' }))); for (const k of keys.children) k.disabled = left > 0 || checking; if (left > 0) msg.textContent = `Too many tries. Wait ${mins(left)}.`; else if (/^Too many/.test(msg.textContent)) msg.textContent = ''; };
    const send = async () => { if (pin.length < 6 || checking) return; checking = true; paint(); let r; try { r = await call('pin', { pin }); } catch (x) { r = { ok: false, wait: 0, say: x.message }; } checking = false; pin = ''; if (r.ok) return; until = Date.now() + r.wait * 1000; msg.textContent = r.say ?? "That's not the PIN."; dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake'); paint(); };
    const press = (k) => { if (checking || until > Date.now()) return; if (k === 'del') pin = pin.slice(0, -1); else if (k === 'go') return send(); else if (pin.length < 12) pin += k; if (!/^Too/.test(msg.textContent)) msg.textContent = ''; paint(); };
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'go']) keys.append(el('button', { type: 'button', class: k === 'go' ? 'go' : '', 'aria-label': { del: 'Delete', go: 'OK' }[k] ?? k, onclick: () => press(k) }, k.length > 1 ? icon(k) : k));
    onkeydown = (e) => { if (F.view !== 'pin') return; if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') press('go'); else if (e.key === 'Escape') call('back'); };
    put('', el('div', { class: 'card pin' }, logo(), el('div', {}, el('h1', {}, 'Parents'), el('p', { class: 'soft' }, 'Type the parent PIN.')), dots, keys, msg, el('div', { class: 'row' }, btn('Back', () => call('back')), btn('Turn off', () => call('off').catch((x) => (msg.textContent = x.message)))))); paint(); tick = setInterval(paint, 500);
  },
  parent() {
    const item = (i, t, s, f, off = false) => el('button', { class: 'item', type: 'button', disabled: off, onclick: f }, icon(i), el('span', {}, el('b', {}, t), s && el('small', {}, s))), msg = el('p', { class: 'err', role: 'alert' }, note), run = (n) => () => call(n).catch((x) => (msg.textContent = x.message)), up = F.update;
    put('', el('div', { class: 'card wide' }, el('div', { class: 'top' }, logo(), el('div', {}, el('h1', {}, F.name || 'This laptop'), el('p', { class: 'soft' }, F.host)), btn('Back to FamNet', () => call('back'), 'pri')),
      el('div', { class: 'list' }, up && item('up', F.busy != null ? (F.busy < 1 ? 'Downloading…' : 'Installing…') : `Update to version ${up.version}`, F.session ? 'Sign in to the normal desktop to update.' : "Linux asks for this laptop's admin password.", () => { note = ''; call('update').then((t) => { note = t; draw(); }).catch((x) => { note = x.message; draw(); }); }, F.busy != null || F.session), F.busy != null && el('progress', F.busy < 1 ? { max: '1', value: String(F.busy) } : {}),
        item('wifi', 'Join a Wi-Fi', 'Pick a network and type its password.', () => go('wifi')), item('bed', 'Hotel Wi-Fi sign-in', 'Opens a plain browser for the sign-in page. It closes once FamNet answers, or after 10 minutes.', run('hotel')),
        item('server', 'Change the server or code', 'Point this laptop at another address, or add it again.', run('change')), item('leave', F.session ? 'Sign out' : 'Close FamNet', F.session ? 'Back to the login screen.' : 'Shows the desktop.', run('quit')), item('off', 'Turn off laptop', '', run('off'))), msg,
      el('div', { class: 'foot' }, el('p', { class: 'soft' }, F.locked ? 'Locked' : 'Not locked', '. Change that in Admin, Devices.'), el('button', { class: `ver ${up ? 'dot' : ''}`, type: 'button', 'aria-label': `Version ${F.version}, what's new${up ? ', update available' : ''}`, onclick: () => go('notes') }, `Version ${F.version}`))));
  },
  notes() {
    const out = [], clean = (s) => s.replace(/\*\*|`|\[([^\]]*)\]\([^)]*\)/g, (_, a) => a ?? ''), all = (F.update ? `## ${F.update.version} (available)\n${F.update.notes}\n` : '') + F.changelog.replace(/^# .*\n/, '');
    for (const l of all.split('\n')) if (/^#+ /.test(l)) out.push(el('h3', {}, clean(l.replace(/^#+ /, '')))); else if (/^\s*[-*] /.test(l)) out.push(el('li', {}, clean(l.replace(/^\s*[-*] /, '')))); else if (l.trim() && !l.startsWith('<!--')) out.push(el('p', {}, clean(l)));
    put('', el('div', { class: 'card wide' }, el('h1', {}, "What's new"), el('div', { class: 'notes', tabindex: '0' }, out), btn('Back', () => go(null))));
  },
  wifi() {
    const box = el('div', { class: 'list scroll' }, el('p', { class: 'soft' }, 'Looking for networks…')), msg = el('p', { class: 'err', role: 'alert' });
    const join = async (n, password) => { msg.textContent = `Joining ${n.ssid}…`; try { await call('join', { ssid: n.ssid, password }); msg.textContent = `Joined ${n.ssid}.`; look(); } catch (x) { msg.textContent = x.message; } };
    const pick = (n) => { if (n.work) return (msg.textContent = 'That is a work or school network. Add it from the normal desktop.'); if (!n.locked || n.on) return join(n, ''); const p = el('input', { type: 'password', autocomplete: 'off', 'aria-label': 'Wi-Fi password' }); box.replaceChildren(el('form', { class: 'card', onsubmit: (e) => { e.preventDefault(); join(n, p.value); } }, el('label', {}, `Password for ${n.ssid}`, p), el('p', { class: 'soft' }, 'Leave it empty if this laptop has joined before.'), el('div', { class: 'row' }, btn('Back', look), el('button', { class: 'btn pri' }, 'Join')))); p.focus(); };
    const look = async () => { try { const l = await call('wifi'); box.replaceChildren(...(l.length ? l.map((n) => el('button', { class: 'item', type: 'button', onclick: () => pick(n) }, el('div', { class: 'bars', 'aria-label': `Signal ${n.signal}%` }, [10, 35, 60, 80].map((x) => el('i', { class: n.signal >= x ? 'on' : '' }))), el('span', {}, el('b', {}, n.ssid), n.on && el('small', {}, 'Connected')), n.locked && icon('lock'))) : [el('p', { class: 'soft' }, 'No networks nearby.')])); } catch (x) { box.replaceChildren(); msg.textContent = x.message; } };
    put('', el('div', { class: 'card wide' }, el('h1', {}, 'Join a Wi-Fi'), box, msg, el('div', { class: 'row' }, btn('Back', () => go(null)), btn('Look again', look)))); look();
  },
  hotel() { put('bar', el('p', {}, el('b', {}, 'Wi-Fi sign-in. '), 'Accept the terms below. FamNet comes back by itself.'), btn('Done', () => call('hotelDone'), 'pri')); },
  kid(title, words, again = true) { put('sky', logo(), el('h1', {}, title), el('p', {}, words), again && btn('Try again', () => call('retry')), el('button', { class: 'par', type: 'button', onclick: () => call('open') }, icon('lock'), 'Parents')); },
  offline() { V.kid("Can't reach FamNet", 'Check the Wi-Fi. This comes back by itself.'); },
  cert() { V.kid("Can't reach FamNet safely", "Ask a parent. If this laptop's date is wrong, fixing it usually helps."); },
  removed() { V.kid('This laptop needs a parent', 'It was taken off FamNet. A parent can add it again with a new code.', false); },
};
function draw() { clearInterval(tick); onkeydown = null; if (!F.view) m.replaceChildren(); if (F.view && V[F.view]) (sub && (F.view === 'parent' || F.view === 'setup') ? V[sub] : V[F.view])(); }
famnet.on((d) => { const same = d.view === F.view; F = d; if (!same) { sub = null; pin = ''; note = ''; } if (!same || (F.view === 'parent' && !sub)) draw(); });
call('facts').then((d) => { if (!F.view) { F = d; draw(); } });
