<script lang="ts">
  import { onDestroy } from 'svelte'; import { api, ApiError } from '../lib/api.ts';
  let { id, path, go, opened, problem, outside, kept, restart = 0 }: { outside: () => void; kept: () => string; id: string; path: string; go: (u: string) => void; opened: (x: { title: string; section: string }) => void; problem: (text: string) => void; restart?: number } = $props();
  let box: HTMLDivElement, frame: HTMLIFrameElement | null = null, size = $state<{ width: number; height: number } | null>(null), w = $state(0), h = $state(0), loading = $state(true), seq = 0;
  const scale = $derived(size && w && h ? Math.min(w / size.width, h / size.height, 2.5) : 1);

  // The portal owns history. Each address gets a fresh frame, because frame history does not survive a refresh.
  $effect(() => { void restart; load(id, path); });
  async function load(id: string, path: string) {
    const mine = ++seq; loading = true;
    try {
      const r = await api(`kid/launch/${id}`, 'POST', {}); if (mine !== seq) return;
      size = r.size; const f = document.createElement('iframe');
      f.setAttribute('sandbox', 'allow-scripts'); f.allow = 'autoplay; fullscreen; gamepad'; f.title = r.title; f.src = r.base + (path || r.entry) + location.hash; f.onload = () => { loading = false; f.focus(); };
      box.replaceChildren((frame = f)); opened(r);
    } catch (e) { if (mine === seq) problem((e as ApiError).message); }
  }
  /** Gives the page about a second to save. */
  export async function pause() { frame?.contentWindow?.postMessage({ famnet: 1, type: 'pause' }, '*'); await new Promise((r) => setTimeout(r, 1200)); }
  onDestroy(() => { seq++; });

  const key = (k: unknown): k is string => typeof k === 'string' && k.length > 0 && k.length <= 200;
  async function message(e: MessageEvent) {
    // Only the page in our own frame, which always has an opaque origin.
    if (!frame || e.source !== frame.contentWindow || e.origin !== 'null' || e.data?.famnet !== 1) return;
    const d = e.data, src = e.source as Window, reply = (x: object) => src.postMessage({ famnet: 1, rid: d.rid, ...x }, '*');
    try {
      if (d.type === 'go') { if (typeof d.path === 'string' && d.path.length < 600 && /^([\w\-./~!$&'()*+,;=:@]|%[\dA-F]{2})*(#[^\s]*)?$/i.test(d.path) && !d.path.includes('..')) go(`/site/${id}/${d.path}`); }
      else if (d.type === 'outside') outside();
      else if (d.type === 'image' && typeof d.image === 'string' && d.image.length < 6e6) { if (kept() === 'off') throw new Error('My Stuff is turned off.'); const o: Record<string, string> = { id, image: d.image }; if (typeof d.title === 'string') o.title = d.title.slice(0, 80); if (typeof d.slot === 'string') o.slot = d.slot; await api('kid/creation', 'POST', o); reply({ value: true }); }
      else if (d.type === 'store' && key(d.key) && (d.value === null || typeof d.value === 'string')) await api('kid/save', 'POST', { id, kind: 'store', key: d.key, value: d.value });
      else if (d.type === 'save' && key(d.key)) { await api('kid/save', 'POST', { id, kind: 'slot', key: d.key, value: JSON.stringify(d.value ?? null) }); reply({ value: true }); }
      else if (d.type === 'load' && key(d.key)) { const { value } = await api(`kid/load?id=${id}&key=${encodeURIComponent(d.key)}`); reply({ value: value === null ? null : JSON.parse(value) }); }
    } catch (x) { if (d.rid) reply({ error: (x as Error).message }); }
  }
</script>
<svelte:window onmessage={message} />
<div class="player" bind:clientWidth={w} bind:clientHeight={h}>
  <div class="box" bind:this={box} class:fixed={!!size} class:loading style:width={size ? `${size.width}px` : null} style:height={size ? `${size.height}px` : null} style:scale={size ? scale : null}></div>
  {#if loading}<div class="wait" role="status"><span class="sr">Loading</span><i></i><i></i><i></i></div>{/if}
</div>
<style>
  .player { position: absolute; inset: 0; display: grid; place-items: center; overflow: hidden; background: var(--bg) } .box { width: 100%; height: 100%; transition: opacity .25s } .box.loading { opacity: 0 } .fixed { flex: none } .box :global(iframe) { display: block; border: 0; width: 100%; height: 100% }
  .wait { position: absolute; display: flex; gap: 10px } .wait i { width: 14px; height: 14px; border-radius: 50%; background: var(--accent); animation: hop .9s infinite alternate ease-in-out } .wait i:nth-child(2) { animation-delay: .2s } .wait i:nth-child(3) { animation-delay: .4s } @keyframes hop { to { translate: 0 -14px; opacity: .5 } }
</style>
