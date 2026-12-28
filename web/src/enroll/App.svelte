<script lang="ts">
  import '@fontsource-variable/figtree'; import '../lib/base.css'; import '../portal/looks.css'; import { api, ApiError } from '../lib/api.ts'; import Scene from '../lib/Scene.svelte';
  let code = $state(''), problem = $state(''), busy = $state(false); const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const clean = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 8), show = $derived(code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);
  async function go() { if (code.length !== 8 || busy) return; busy = true; problem = ''; try { await api('public/enroll', 'POST', { code }); location.replace('/'); } catch (e) { problem = (e as ApiError).message; code = ''; } busy = false; }
  // A scanned QR code carries the code after the #, which never reaches a server log.
  const h = clean(location.hash.slice(1)); if (h.length === 8) { code = h; history.replaceState(null, '', '/enroll'); }
</script>
<div class="look g8 a-coral" class:dark><Scene look="g8" night={dark} left={0.7} />
  <main><form onsubmit={(e) => { e.preventDefault(); go(); }}><h1>Add this device to FamNet</h1><p>A parent can get a code in FamNet Admin, under Devices.</p>
    <label for="c">Device code</label><input id="c" value={show} oninput={(e) => { code = clean(e.currentTarget.value); e.currentTarget.value = code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code; problem = ''; }} autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX" aria-describedby="m" /><p id="m" class="bad" role="alert">{problem}</p>
    <button disabled={code.length !== 8 || busy}>Add this device</button><a href="/admin">I'm a parent</a></form></main></div>
<style>
  .look { --font: 'Figtree Variable', system-ui, sans-serif } main { position: relative; min-height: 100dvh; display: grid; place-items: center; padding: 20px } form { width: min(400px, 100%); padding: 32px 30px 24px; background: var(--card); border-radius: 24px; box-shadow: 0 20px 60px rgb(10 30 50 / .3) } h1 { font-size: 1.550rem; font-weight: 700; letter-spacing: -.02em; line-height: 1.2; text-wrap: balance } p { margin-top: 8px; color: var(--soft); line-height: 1.5 }
  label { display: block; margin: 22px 0 7px; font-weight: 600; font-size: .92rem } input { width: 100%; height: 60px; border-radius: 14px; border: 1.500px solid var(--line); background: var(--bg); text-align: center; font-size: 1.600rem; font-weight: 650; letter-spacing: .1em } input:focus { border-color: var(--accent); outline: none } input::placeholder { color: var(--soft); opacity: .5 } .bad { min-height: 1.500em; color: var(--accent); font-weight: 550; font-size: .94rem }
  button { width: 100%; height: 52px; margin-top: 8px; border-radius: 14px; background: var(--accent); color: var(--on); font-weight: 650 } button:disabled { opacity: .45; cursor: default } a { display: block; margin: 18px auto 0; width: max-content; padding: 6px; color: var(--soft) }
</style>
