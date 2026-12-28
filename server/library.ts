import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { UserError, type Manifest } from './content.ts';

/** One ZIM file, as Kiwix describes it. */
export interface Book { id: string; file: string; stem: string; name: string; flavour: string; title: string; description: string; articles: number; date: string; size: number; icon: Buffer | null; older: string[] }
export interface Entry { key: string; name: string; flavour: string; title: string; summary: string; date: string; articles: number; size: number; url: string; have: 'no' | 'yes' | 'old'; pick: Pick | null }
interface Pick { ages: [number, number]; note: string }
export interface Hit { book: string; bookTitle: string; title: string; path: string; text: string }

// Books made for kids or safe to suggest. Anything else gets a warning, because nobody checked it for children.
const PICKS: Record<string, Pick> = {
  vikidia_en_all: { ages: [7, 13], note: 'An encyclopedia written for ages 8 to 13. The best place to start.' },
  phet_en_all: { ages: [8, 99], note: 'Science and math experiments to play with, from the University of Colorado.' },
};
const CATALOG = 'https://opds.library.kiwix.org/catalog/v2/entries';
const XML: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) => e[0] === '#' ? String.fromCodePoint(Number(e[1] === 'x' ? `0${e.slice(1)}` : e.slice(1)) || 32) : XML[e] ?? m);
const strip = (s: string) => plain(plain(s).replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
const slug = (s: string) => `book-${s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`.slice(0, 60).replace(/-$/, '');
const SMALL = new Set('a an the is are was were do does did how why what who when where which of in on to for and can i it my me about tell'.split(' '));
const SAFE = /^[\w][\w.\-]{0,150}\.zim$/;

/**
 * Kiwix is a separate, unmodified program. FamNet runs it on localhost and passes pages through,
 * so the same device, age and time checks apply to books as to everything else.
 */
export class Library {
  books: Book[] = []; problems: { file: string; error: string }[] = [];
  download: { title: string; file: string; size: number; done: number; state: 'loading' | 'checking' | 'done' | 'failed'; error: string } | null = null;
  readonly dir: string; readonly available: boolean;
  #bin: string; #child: ChildProcess | null = null; #port = 0; #stop = false; #abort: AbortController | null = null; #key = ''; #queue: Promise<void> = Promise.resolve();
  #catalog = new Map<string, { at: number; list: Entry[] }>();
  constructor(data: string, bin: string) { this.dir = path.join(data, 'zim'); this.#bin = bin; this.available = fs.existsSync(path.join(bin, 'kiwix-serve')); fs.mkdirSync(this.dir, { recursive: true }); }

  /** Reads /data/zim again. Starts, restarts or stops the reader to match. */
  refresh(): Promise<void> { return (this.#queue = this.#queue.then(() => this.#refresh()).catch((e: Error) => { console.error(`Library: ${e.message}`); })); }
  async #refresh() {
    if (!this.available || this.#stop) return;
    const files = fs.readdirSync(this.dir).filter((f) => f.endsWith('.zim')).sort();
    const xml = path.join(this.dir, '.library.xml'), problems: Library['problems'] = [], good: string[] = [];
    fs.rmSync(xml, { force: true });
    for (const f of files) {
      if (!SAFE.test(f) || !fs.lstatSync(path.join(this.dir, f)).isFile()) { problems.push({ file: f, error: 'Use a plain file name with only letters, numbers, dots, dashes and underscores.' }); continue; }
      if (await this.#manage(xml, path.join(this.dir, f))) good.push(f); else problems.push({ file: f, error: 'Kiwix could not read this file. It may be incomplete. Download it again.' });
    }
    const text = good.length ? fs.readFileSync(xml, 'utf8') : '', found = new Map<string, Book>();
    for (const [, raw] of text.matchAll(/<book\s([^>]*?)\/?>/g)) {
      const a = Object.fromEntries([...raw.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], plain(m[2])])), file = path.basename(a.path ?? '');
      if (!good.includes(file)) continue;
      const stem = file.slice(0, -4), name = a.name || stem.replace(/_\d{4}-\d\d\w?$/, '');
      const b: Book = { id: slug(name), file, stem, name, flavour: a.flavour ?? '', title: (a.title || name).slice(0, 80), description: (a.description ?? '').slice(0, 200), articles: Number(a.articleCount) || 0, date: a.date ?? '', size: fs.statSync(path.join(this.dir, file)).size, icon: a.favicon ? Buffer.from(a.favicon, 'base64') : null, older: [] };
      // Two files of the same book: the newer one is read, the other is offered for deletion.
      const twin = found.get(b.id), keep = !twin || twin.date <= b.date ? b : twin, drop = keep === b ? twin : b;
      keep.older = [...(twin?.older ?? []), ...(drop ? [drop.file] : [])]; found.set(b.id, keep);
    }
    this.books = [...found.values()]; this.problems = problems;
    const key = this.books.map((b) => `${b.file}:${b.size}`).join('|');
    if (key === this.#key && this.#child) return;
    this.#key = key; await this.#halt();
    if (this.books.length) await this.#serve(xml);
  }
  #manage(xml: string, file: string) { return new Promise<boolean>((ok) => { const c = spawn(path.join(this.#bin, 'kiwix-manage'), [xml, 'add', file], { stdio: 'ignore' }); c.on('exit', (code) => ok(code === 0)); c.on('error', () => ok(false)); }); }
  async #serve(xml: string) {
    const port = await new Promise<number>((ok, no) => { const s = net.createServer().once('error', no).listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => ok(p)); }); });
    // Localhost only, no way out to the web, and it ends if FamNet ends.
    const c = spawn(path.join(this.#bin, 'kiwix-serve'), ['--port', String(port), '--address', '127.0.0.1', '--urlRootLocation', '/k', '--blockexternal', '--nolibrarybutton', '--nosearchbar', '--attachToProcess', String(process.pid), '--library', xml], { stdio: 'ignore' });
    this.#child = c; this.#port = port;
    c.on('error', () => {}); c.on('exit', () => { if (this.#child !== c) return; this.#child = null; if (!this.#stop) { console.warn('Library: the reader stopped. Starting it again.'); this.#key = ''; setTimeout(() => this.refresh(), 2000).unref(); } });
    for (let i = 0; i < 100 && this.#child === c; i++) { if (await this.#get('/k/catalog/v2/root.xml').then((r) => (r.resume(), true), () => false)) return; await new Promise((r) => setTimeout(r, 50)); }
  }
  async #halt() { const c = this.#child; this.#child = null; if (c && c.exitCode === null) { const gone = new Promise((r) => c.once('exit', r)); c.kill(); await gone; } }
  async close() { this.#stop = true; this.#abort?.abort(); await this.#queue; await this.#halt(); }

  /** What a book looks like to the rest of FamNet: content in the Library section. */
  manifest(b: Book): Manifest {
    const p = PICKS[b.name], first = b.name.split('_')[0].toLowerCase().replace(/[^a-z0-9-]/g, '');
    return { schema: 1, id: b.id, title: b.title, description: b.description || undefined, type: 'zim', entry: '', address: first ? `${first}.fam` : undefined, section: 'library', ages: p ? { min: p.ages[0], max: p.ages[1] } : { min: 13, max: 99 }, tags: ['book', 'read'], license: "Stated in the book's own pages", source: `Kiwix, ${b.file}` };
  }
  get(id: string) { return this.books.find((b) => b.id === id) ?? null; }
  checked(b: Book) { return b.name in PICKS; }

  #get(url: string, headers: http.OutgoingHttpHeaders = {}) {
    return new Promise<http.IncomingMessage>((ok, no) => { if (!this.#port) return no(new Error('not running')); const r = http.get({ host: '127.0.0.1', port: this.#port, path: url, headers, timeout: 15_000 }, ok); r.on('timeout', () => r.destroy(new Error('slow'))); r.on('error', no); });
  }
  async #text(url: string) { const r = await this.#get(url); let s = ''; r.setEncoding('utf8'); for await (const c of r) s += c; return r.statusCode === 200 ? s : ''; }

  /** One page or picture from one book. `rel` is still percent-encoded. */
  async send(req: FastifyRequest, reply: FastifyReply, b: Book, rel: string, base: string, inject: string) {
    const refuse = (code: number, error: string) => reply.code(code).send({ error });
    let clear: string; try { clear = decodeURIComponent(rel.split('?')[0]); } catch { return refuse(404, 'Not found.'); }
    if (clear.split('/').includes('..') || /[\0-\x20\\]/.test(rel)) return refuse(404, 'Not found.');
    const root = `/k/content/${b.stem}`;
    const r = await this.#get(`${root}/${rel}`, req.headers.range ? { range: req.headers.range } : {}).catch(() => null);
    if (!r) return refuse(503, 'The Library is starting. Try again in a moment.');
    const code = r.statusCode ?? 500, to = r.headers.location;
    if (code >= 300 && code < 400 && to) {
      r.resume(); const p = new URL(to, `http://x${root}/`);
      return p.host === 'x' && p.pathname.startsWith(`${root}/`) ? reply.redirect(new URL(base).pathname + p.pathname.slice(root.length + 1) + p.search) : refuse(404, 'Not found.');
    }
    if (code !== 200 && code !== 206) { r.resume(); return refuse(404, 'That page is not in this book.'); }
    const type = r.headers['content-type'] ?? 'application/octet-stream';
    if (/^text\/html/i.test(type) && code === 200) {
      let html = ''; r.setEncoding('utf8'); for await (const c of r) html += c;
      const at = /<head[^>]*>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html), i = at ? at.index + at[0].length : 0;
      return reply.header('cache-control', 'no-store').type('text/html; charset=utf-8').send(html.slice(0, i) + inject + html.slice(i));
    }
    for (const h of ['content-length', 'content-range', 'accept-ranges'] as const) if (r.headers[h]) reply.header(h, r.headers[h]);
    return reply.code(code).type(type).send(r);
  }

  /** Titles first, then full text. */
  async search(books: { id: string; title: string }[], ask: string, limit = 12): Promise<Hit[]> {
    // Kids ask whole questions. Search for the words that matter.
    const q = ask.toLowerCase().replace(/[?!.,"]/g, ' ').split(/\s+/).filter((w) => w && !SMALL.has(w)).join(' ') || ask;
    const one = async ({ id, title }: { id: string; title: string }): Promise<Hit[]> => {
      const b = this.get(id); if (!b) return [];
      const at = `content=${encodeURIComponent(b.stem)}`, w = encodeURIComponent(q), root = `/k/content/${b.stem}/`;
      const [names, text] = await Promise.all([this.#text(`/k/suggest?${at}&term=${w}&count=5`).catch(() => ''), this.#text(`/k/search?${at}&pattern=${w}&format=xml&pageLength=${limit}`).catch(() => '')]);
      const hits = new Map<string, Hit>(), add = (p: string, t: string, x: string) => { const old = hits.get(p); if (old) old.text ||= x; else if (!/^(category|template|file|portal|help|user|vikidia|wikipedia)( talk)?:/i.test(t)) hits.set(p, { book: b.id, bookTitle: title, title: t, path: p, text: x }); };
      let list: { value: string; kind: string; path?: string }[] = []; try { list = JSON.parse(names); } catch { /* none */ }
      for (const s of list) if (s.kind === 'path' && s.path) add(s.path.split('/').map(encodeURIComponent).join('/'), strip(s.value), '');
      for (const [, x] of text.matchAll(/<item>([\s\S]*?)<\/item>/g)) { const g = (t: string) => new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(x)?.[1] ?? '', link = plain(g('link')); if (link.startsWith(root)) add(link.slice(root.length), strip(g('title')), strip(g('description')).replace(/^\.{3}/, '').replace(/\[\d+\]/g, '').replace(/ ?Maintenance of this page has been requested\. The following actions are to be taken: (To bind \(orphan\))?/, '').slice(0, 180)); }
      return [...hits.values()];
    };
    const per = await Promise.all(books.map(one)), out: Hit[] = [];
    for (let i = 0; out.length < limit && per.some((p) => i < p.length); i++) for (const p of per) if (p[i] && out.length < limit) out.push(p[i]);
    return out;
  }

  // --- the Kiwix catalog. Contacted only when a parent asks.
  async catalog(q: string): Promise<Entry[]> {
    let c = this.#catalog.get(q);
    if (!c || c.at < Date.now() - 3600_000) {
      const ask = async (query: string) => { const r = await fetch(`${CATALOG}?lang=eng&${query}`, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'famnet' } }).catch(() => null); if (!r) throw new UserError("Kiwix's catalog didn't answer. Try again later."); if (!r.ok) throw new UserError(`Kiwix's catalog answered with an error (${r.status}). Try again later.`); return this.#entries(await r.text()); };
      const list = q ? await ask(`count=60&q=${encodeURIComponent(q)}`) : (await Promise.all(Object.keys(PICKS).map((n) => ask(`name=${n}`)))).flat();
      this.#catalog.set(q, (c = { at: Date.now(), list })); if (this.#catalog.size > 50) this.#catalog.delete(this.#catalog.keys().next().value!);
    }
    return c.list.map((e) => { const mine = this.books.find((b) => b.name === e.name && b.flavour === e.flavour), file = path.basename(new URL(e.url).pathname); return { ...e, have: !mine ? 'no' : mine.file === file || mine.date >= e.date ? 'yes' : 'old' }; });
  }
  #entries(xml: string): Entry[] {
    return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, x]) => {
      const g = (t: string) => plain(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(x)?.[1] ?? ''), link = /<link[^>]*type="application\/x-zim"[^>]*>/.exec(x)?.[0] ?? '', url = plain(/href="([^"]*)"/.exec(link)?.[1] ?? '').replace(/\.meta4$/, ''), size = Number(/length="(\d+)"/.exec(link)?.[1]);
      let ok = false; try { const u = new URL(url); ok = u.protocol === 'https:' && /(^|\.)kiwix\.org$/.test(u.hostname) && SAFE.test(path.basename(u.pathname)); } catch { /* skip */ }
      return ok && size ? [{ key: path.basename(new URL(url).pathname), name: g('name'), flavour: g('flavour'), title: g('title'), summary: g('summary'), date: g('dc:issued').slice(0, 10), articles: Number(g('articleCount')) || 0, size, url, have: 'no' as const, pick: PICKS[g('name')] ?? null }] : [];
    });
  }

  /** Starts one download. It carries on in the background; Admin asks how it is going. */
  async fetch(key: string, done: () => void) {
    if (this.download && ['loading', 'checking'].includes(this.download.state)) throw new UserError('One book is already downloading. Wait for it to finish.');
    const e = [...this.#catalog.values()].flatMap((c) => c.list).find((x) => x.key === key); if (!e) throw new UserError('Look for the book again first.');
    const part = path.join(this.dir, `${key}.part`), at = () => { try { return fs.statSync(part).size; } catch { return 0; } };
    const s = fs.statfsSync(this.dir), free = s.bavail * s.bsize; if (e.size - at() > free - 500e6) throw new UserError(`There isn't room for this book. It needs ${Math.ceil(e.size / 1e6)} MB and the disk has ${Math.floor(free / 1e6)} MB free.`);
    const d = (this.download = { title: e.title, file: key, size: e.size, done: at(), state: 'loading' as NonNullable<Library['download']>['state'], error: '' }), ab = (this.#abort = new AbortController());
    void (async () => {
      try {
        // Kiwix publishes the checksum and its mirrors next to each file.
        const meta = await fetch(`${e.url}.meta4`, { signal: AbortSignal.any([ab.signal, AbortSignal.timeout(20_000)]) }).then((r) => (r.ok ? r.text() : ''), () => '');
        const want = /<hash type="sha-256">\s*([\da-f]{64})/i.exec(meta)?.[1].toLowerCase(); if (!want) throw new UserError("Kiwix didn't give a checksum for this book, so FamNet won't use it. Try again later.");
        const from = [...new Set([e.url, ...[...meta.matchAll(/<url[^>]*>\s*(https:[^<\s]+)/g)].map((m) => plain(m[1]))])].slice(0, 8);
        for (let i = 0; at() < e.size; i++) {
          if (i >= from.length * 2) throw new UserError('The download kept stopping. Try again and it carries on from here.');
          await this.#pull(from[i % from.length], part, at(), e.size, ab.signal, (n) => (d.done = n)).catch((x) => { if (ab.signal.aborted) throw x; });
        }
        d.state = 'checking'; const h = crypto.createHash('sha256'); await pipeline(fs.createReadStream(part), h, { signal: ab.signal });
        if (h.digest('hex') !== want) { fs.rmSync(part, { force: true }); throw new UserError('The file that arrived was damaged, so it was thrown away. Try again.'); }
        const old = this.books.filter((b) => b.name === e.name && b.flavour === e.flavour && b.file !== key).map((b) => b.file);
        fs.renameSync(part, path.join(this.dir, key)); await this.refresh();
        if (old.length && this.books.some((b) => b.file === key)) { for (const f of old) fs.rmSync(path.join(this.dir, f), { force: true }); await this.refresh(); }
        d.state = 'done'; done();
      } catch (x) { if (this.download === d) { if (ab.signal.aborted) this.download = null; else { d.state = 'failed'; d.error = x instanceof UserError ? x.message : 'The download failed. Try again and it carries on from here.'; } } }
    })();
  }
  async #pull(url: string, part: string, from: number, size: number, stop: AbortSignal, tell: (n: number) => void) {
    // A mirror that goes quiet for 30 seconds is given up on, however big the file is.
    const quiet = new AbortController(); let t = setTimeout(() => quiet.abort(), 30_000), n = from;
    try {
      const r = await fetch(url, { headers: from ? { range: `bytes=${from}-` } : {}, signal: AbortSignal.any([stop, quiet.signal]) });
      if (!r.body || (r.status !== 206 && r.status !== 200) || !r.url.startsWith('https:')) throw new Error('bad answer');
      if (r.status === 200) n = 0;
      const meter = async function* (src: AsyncIterable<Uint8Array>) { for await (const c of src) { clearTimeout(t); t = setTimeout(() => quiet.abort(), 30_000); n += c.length; if (n > size) throw new Error('too long'); tell(n); yield c; } };
      await pipeline(Readable.fromWeb(r.body as never), meter, fs.createWriteStream(part, { flags: n ? 'a' : 'w' }));
    } catch (x) { if (n > size) fs.rmSync(part, { force: true }); throw x; } finally { clearTimeout(t); }
  }
  cancel() { this.#abort?.abort(); for (const f of fs.readdirSync(this.dir)) if (f.endsWith('.zim.part')) fs.rmSync(path.join(this.dir, f), { force: true }); this.download = null; }
  async remove(id: string) { const b = this.get(id); if (!b) return; for (const f of [b.file, ...b.older]) fs.rmSync(path.join(this.dir, f), { force: true }); await this.refresh(); }
}
