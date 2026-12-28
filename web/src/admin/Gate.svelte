<script lang="ts">
  import { startAuthentication } from '@simplewebauthn/browser'; import { api } from '../lib/api.ts'; import Icon from '../lib/Icon.svelte'; import Scene from '../lib/Scene.svelte';
  let { me, done }: { me: any; done: () => void } = $props();
  const p = new URLSearchParams(location.search).get('problem'), dark = document.documentElement.classList.contains('dark');
  let problem = $state(p === 'unlinked' ? "That account isn't linked to a parent yet. Sign in with your password, then link it in Settings." : p === 'oidc' ? "Single sign-on didn't work. Try again, or use your password." : ''), username = $state(''), password = $state(''), again = $state(''), code = $state(''), trust = $state(true), busy = $state(false), proxy = $state<string | null>(null);
  if (me.setupNeeded) api('public/setup').then((r) => (proxy = r.proxy)).catch(() => {});
  async function act(f: () => Promise<unknown>) { busy = true; problem = ''; try { await f(); done(); } catch (e) { problem = (e as Error).name === 'NotAllowedError' ? 'The passkey was cancelled.' : (e as Error).message; } busy = false; }
  const setup = () => { if (password !== again) return (problem = "The two passwords don't match."); act(() => api('public/setup', 'POST', { code, username, password, publicUrl: location.origin, trustProxy: !!proxy && trust })); };
  const passkey = () => act(async () => { const optionsJSON = await api('parent/passkey/login-options', 'POST', {}); await api('parent/passkey/login', 'POST', await startAuthentication({ optionsJSON })); });
</script>
<div class="wrap"><Scene look="g8" night={dark} left={0.3} />
  <main>{#if me.setupNeeded}
    <form class="box" onsubmit={(e) => { e.preventDefault(); setup(); }}><img src="/favicon.svg" alt="" width="52" height="52" /><h1>Set up FamNet</h1><p class="soft">Make your parent account. You add kids and devices next.</p>
      <label class="field"><span>Setup code</span><input bind:value={code} inputmode="numeric" autocomplete="off" required /><small>It's in the container's log on your server.</small></label>
      <label class="field"><span>Username</span><input bind:value={username} autocomplete="username" maxlength="40" required /></label>
      <label class="field"><span>Password</span><input type="password" bind:value={password} autocomplete="new-password" minlength="10" required /><small>At least 10 characters.</small></label>
      <label class="field"><span>Password again</span><input type="password" bind:value={again} autocomplete="new-password" required /></label>
      {#if proxy}<label class="check"><input type="checkbox" bind:checked={trust} /><span>I use a reverse proxy, and it's the one at {proxy}<small>FamNet needs this to tell your home network from the outside.</small></span></label>{/if}
      {#if problem}<p class="err" role="alert">{problem}</p>{/if}<button class="btn pri" disabled={busy}>Create account</button></form>
  {:else}
    <form class="box" onsubmit={(e) => { e.preventDefault(); act(() => api('parent/login', 'POST', { username, password })); }}><img src="/favicon.svg" alt="" width="52" height="52" /><h1>Parent sign-in</h1>
      {#if me.oidc}<a class="btn pri" href="/api/parent/oidc/start">{me.oidc.name}</a>{/if}{#if me.passkeys}<button type="button" class="btn" onclick={passkey} disabled={busy}><Icon name="key" size={19} />Use a passkey</button>{/if}{#if me.oidc || me.passkeys}<div class="or"><span>or use your password</span></div>{/if}
      <label class="field"><span>Username</span><input bind:value={username} autocomplete="username" required /></label><label class="field"><span>Password</span><input type="password" bind:value={password} autocomplete="current-password" required /></label>
      {#if problem}<p class="err" role="alert">{problem}</p>{/if}<button class="btn {me.oidc ? '' : 'pri'}" disabled={busy}>Sign in</button></form>{/if}</main></div>
<style>
  .wrap { position: relative; min-height: 100dvh } main { position: relative; min-height: 100dvh; display: grid; place-items: center; padding: 20px } .box { width: min(400px, 100%); padding: 30px; display: grid; gap: 16px; background: var(--card); border-radius: 22px; box-shadow: 0 22px 70px rgb(8 25 40 / .35) } .btn { min-height: 48px } .box p { line-height: 1.45 } .check { display: flex; gap: 11px; line-height: 1.4; font-size: .94rem } .check input { width: 19px; height: 19px; margin: 2px 0 0; accent-color: var(--accent); flex: none } .check small { display: block; color: var(--soft); margin-top: 3px }
  .or { display: flex; align-items: center; gap: 12px; color: var(--soft); font-size: .88rem } .or::before, .or::after { content: ''; flex: 1; border-top: 1px solid var(--line) }
</style>
