<script lang="ts">
  import '@fontsource-variable/figtree'; import '../lib/base.css'; import './admin.css'; import { api } from '../lib/api.ts'; import Icon from '../lib/Icon.svelte';
  import { run, say, ui } from './ui.svelte.ts'; import Gate from './Gate.svelte'; import Overview from './Overview.svelte'; import Kids from './Kids.svelte'; import Devices from './Devices.svelte'; import Content from './Content.svelte'; import Library from './Library.svelte'; import Settings from './Settings.svelte'; import Modal from './Modal.svelte'; import Notes from './Notes.svelte';
  let me = $state<any>(null), failed = $state(''), page = $state('overview'), arg = $state(''), version = $state<any>(null), notes = $state(false), theme = $state(localStorage.theme ?? 'auto');
  const PAGES = [['overview', 'Overview', 'home'], ['kids', 'Kids', 'users'], ['devices', 'Devices', 'device'], ['content', 'Content', 'grid'], ['library', 'Library', 'library'], ['settings', 'Settings', 'settings']];
  async function load() {
    try { me = await api('parent/me'); failed = ''; } catch (e) { failed = (e as Error).message; return; }
    if (me.parent) { if (location.pathname === '/login') history.replaceState(null, '', '/admin'); version = await run('admin/version'); }
    else if (me.oidc?.auto && location.pathname !== '/login' && !me.setupNeeded) location.href = '/api/parent/oidc/start';
  }
  load();
  function route() { const [, p = '', a = ''] = /^#\/(\w*)\/?([\w-]*)/.exec(location.hash) ?? []; page = PAGES.some((x) => x[0] === p) ? p : 'overview'; arg = a; if (location.hash.includes('problem=linked')) { say('That sign-on account already belongs to another parent.', true); history.replaceState(null, '', '#/settings'); } }
  route();
  $effect(() => { document.documentElement.className = theme === 'auto' ? '' : theme; const m = matchMedia('(prefers-color-scheme: dark)'); const f = () => { if (theme === 'auto') document.documentElement.className = m.matches ? 'dark' : 'light'; }; f(); m.addEventListener('change', f); localStorage.theme = theme; return () => m.removeEventListener('change', f); });
  async function out() { await run('parent/logout', 'POST', {}); location.href = '/login'; }
  const v = $derived(version && version.version);
</script>
<svelte:window onhashchange={route} />
{#if failed}<main class="mid"><div class="card box"><h1>Admin is closed here</h1><p class="soft">{failed}</p><a class="btn" href="/">Go to FamNet</a></div></main>
{:else if me && !me.parent}<Gate {me} done={load} />
{:else if me}
  <div class="app">
    <nav class="menu"><a class="brand" href="#/overview"><img src="/favicon.svg" alt="" width="34" height="34" /><span>FamNet</span></a>
      <ul>{#each PAGES as [id, name, icon]}<li><a href="#/{id}" aria-current={page === id ? 'page' : undefined}><Icon name={icon} size={21} /><span>{name}</span></a></li>{/each}</ul>
      <div class="foot"><div class="seg" role="group" aria-label="Theme">{#each ['auto', 'light', 'dark'] as t}<button aria-pressed={theme === t} onclick={() => (theme = t)}>{t[0].toUpperCase() + t.slice(1)}</button>{/each}</div>
        <button class="btn quiet" onclick={out}><Icon name="leave" size={18} />Sign out {me.parent.username}</button>{#if v}<button class="ver" onclick={() => (notes = true)}>Version {v}{#if version.update}<i title="Update available"></i><span class="sr">, update available</span>{/if}</button>{/if}</div></nav>
    <main class="page">{#if page === 'overview'}<Overview />{:else if page === 'kids'}{#key arg}<Kids open={arg} />{/key}{:else if page === 'devices'}<Devices />{:else if page === 'content'}{#key arg}<Content open={arg} />{/key}{:else if page === 'library'}<Library />{:else}<Settings {me} bind:version showNotes={() => (notes = true)} {out} bind:theme />{/if}</main>
  </div>
{/if}
{#if notes && version}<Modal title="What's new" close={() => (notes = false)}><Notes {version} /></Modal>{/if}
{#if ui.ask}{@const a = ui.ask}<Modal title={a.title} close={() => a.done(false)}><p>{a.text}</p>{#snippet foot()}<button class="btn" onclick={() => a.done(false)}>Cancel</button><button class="btn {a.danger ? 'bad' : 'pri'}" onclick={() => a.done(true)}>{a.yes}</button>{/snippet}</Modal>{/if}
<div class="toasts" popover="manual" {@attach (n) => { if (ui.toast) { n.hidePopover(); n.showPopover(); } else n.hidePopover(); }}><div class:bad={ui.bad} role="status">{ui.toast}</div></div>
<style>
  .mid { min-height: 100dvh; display: grid; place-items: center; padding: 20px } .box { padding: 30px; max-width: 440px; display: grid; gap: 14px; justify-items: start }
  .app { display: grid; grid-template-columns: 224px minmax(0, 1fr); min-height: 100dvh } .menu { position: sticky; top: 0; height: 100dvh; padding: 20px 12px 16px; display: flex; flex-direction: column; gap: 18px; background: var(--card); border-right: 1px solid var(--line) } .brand { display: flex; align-items: center; gap: 11px; padding: 0 8px; font-weight: 700; font-size: 1.15rem; letter-spacing: -.02em; text-decoration: none }
  li a { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 12px; border-radius: 11px; text-decoration: none; font-weight: 600; color: var(--soft); margin-bottom: 2px } li a:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 5%, transparent) } li a[aria-current] { color: var(--accent); background: var(--tint) }
  .foot { margin-top: auto; display: grid; gap: 8px; justify-items: start } .foot .btn { color: var(--soft); max-width: 100%; overflow: hidden } .ver { position: relative; color: var(--soft); font-size: .86rem; padding: 6px 10px; text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 3px } .ver:hover { color: var(--ink) } .ver i { position: absolute; right: 0; top: 4px; width: 8px; height: 8px; border-radius: 50%; background: #e4572e }
  .page { padding: 34px clamp(16px, 4vw, 48px) 80px; max-width: 1120px; width: 100% } .toasts { border: 0; padding: 0; background: none; inset: auto 0 26px; margin: 0 auto; width: max-content; max-width: calc(100vw - 24px); overflow: visible } .toasts div { padding: 12px 20px; border-radius: 13px; background: var(--ink); color: var(--bg); font-weight: 600; box-shadow: 0 10px 34px rgb(0 0 0 / .3) } .toasts .bad { background: #a3231b; color: #fff }
  @media (max-width: 760px) { .app { display: block; padding-bottom: 68px } .menu { position: fixed; z-index: 10; top: auto; bottom: 0; left: 0; right: 0; height: auto; padding: 5px 6px calc(5px + env(safe-area-inset-bottom)); border: 0; border-top: 1px solid var(--line) } .brand, .foot { display: none } .menu ul { display: flex } li { flex: 1 } li a { flex-direction: column; justify-content: center; gap: 3px; min-height: 54px; padding: 0; font-size: .74rem; margin: 0 } li a[aria-current] { background: none } .page { padding-top: 22px } .toasts { bottom: 84px } }
</style>
