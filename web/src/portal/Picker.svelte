<script lang="ts">
  import { api, ApiError } from '../lib/api.ts'; import Avatar from '../lib/Avatar.svelte'; import Icon from '../lib/Icon.svelte'; import Scene from '../lib/Scene.svelte'; import { young } from './copy.ts'; import Parents from './Parents.svelte';
  let { sysDark, done }: { sysDark: boolean; done: () => void } = $props();
  type Who = { id: number; nickname: string; avatar: string; look: string; mode: string; signIn: 'picture' | 'pin' | 'password' };
  let inApp = $state(false), people = $state<Who[] | null>(null), who = $state<Who | null>(null), secret = $state(''), problem = $state(''), wait = $state(0), busy = $state(false), shake = $state(0);
  const load = () => api('device/profiles').then((r) => { people = r.profiles; inApp = r.app; }).catch((e: ApiError) => { if (e.code === 'device') location.replace('/'); else { problem = e.message; setTimeout(load, 4000); } });
  load();
  const hour = new Date().getHours(), night = hour < 6 || hour >= 20;
  // With nobody picked, the page wears the youngest look on the device, so every kid here can use it.
  const look = $derived(who?.look ?? people?.[0]?.look ?? 'g8'), scene = $derived(young(look) || look === 'g8');
  const dark = $derived(who ? who.mode === 'dark' || (who.mode === 'auto' && sysDark) : night);
  $effect(() => { if (!wait) return; const t = setInterval(() => { wait = Math.max(0, wait - 1); if (!wait) problem = ''; }, 1000); return () => clearInterval(t); });

  async function go(p: Who) {
    if (busy || wait) return; busy = true; problem = '';
    try { await api('device/signin', 'POST', { profileId: p.id, secret }); done(); }
    catch (e) { const x = e as ApiError; problem = x.message; wait = x.wait ?? 0; secret = ''; shake++; }
    busy = false;
  }
  function pick(p: Who) { who = p; secret = ''; problem = ''; if (p.signIn === 'picture') go(p); }
  const press = (d: string) => { if (wait || busy) return; problem = ''; if (secret.length < 8) secret += d; };
  function keys(e: KeyboardEvent) {
    if (who?.signIn !== 'pin') return;
    if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') secret = secret.slice(0, -1); else if (e.key === 'Enter' && secret.length >= 4 && (e.target as HTMLElement).tagName !== 'BUTTON') go(who); else if (e.key === 'Escape') who = null;
  }
</script>
<svelte:window onkeydown={keys} />
<div class="look {look} a-sky pick" class:dark class:scenic={scene}>
  {#if scene}<Scene {look} night={dark} left={0.62} />{/if}
  <main>
    {#if people && !people.length}<div class="panel"><h1>No one here yet</h1><p class="hint">Ask a parent to pick who can use this device. It's in FamNet Admin, under Devices.</p></div>
    {:else if people && (!who || who.signIn === 'picture')}
      <h1 class="ask">Who's here?</h1>
      <ul class="faces" class:many={people.length > 4}>{#each people as p, i (p.id)}<li style:--i={i}><button onclick={() => pick(p)} disabled={busy}><span class="face"><Avatar name={p.avatar} size="100%" /></span><span class="name">{p.nickname}</span></button></li>{/each}</ul>
      {#if problem}<p class="oops" role="alert">{problem}</p>{/if}
    {:else if who}
      <div class="panel">
        <button class="leave" onclick={() => (who = null)} aria-label="Go back"><Icon name="back" weight={2.4} /></button>
        <Avatar name={who.avatar} size={84} />
        <h1>{young(look) ? `Hi, ${who.nickname}!` : who.nickname}</h1>
        {#if who.signIn === 'pin'}
          {#key shake}<div class="dots" class:shake={shake > 0} aria-label="{secret.length} numbers entered">{#each Array(Math.max(4, secret.length)) as _, i}<i class:on={i < secret.length}></i>{/each}</div>{/key}
          <p class="msg" class:bad={problem} role="status">{wait ? `Take a break. Try again in ${wait > 59 ? `${Math.ceil(wait / 60)} min` : `${wait} s`}.` : problem || 'Type your PIN'}</p>
          <div class="pad">{#each '123456789' as d}<button onclick={() => press(d)} disabled={!!wait}>{d}</button>{/each}
            <button class="aux" onclick={() => (secret = secret.slice(0, -1))} aria-label="Erase"><Icon name="erase" /></button><button onclick={() => press('0')} disabled={!!wait}>0</button><button class="ok" onclick={() => who && go(who)} disabled={secret.length < 4 || busy || !!wait} aria-label="Go"><Icon name="check" weight={2.8} /></button></div>
        {:else}
          <form onsubmit={(e) => { e.preventDefault(); if (who) go(who); }}>
            <label class="sr" for="pw">Password</label><!-- svelte-ignore a11y_autofocus --><input id="pw" type="password" autocomplete="off" placeholder="Password" autofocus bind:value={secret} disabled={!!wait} />
            <p class="msg" class:bad={problem} role="status">{wait ? `Too many tries. Wait ${wait > 59 ? `${Math.ceil(wait / 60)} min` : `${wait} s`}.` : problem}</p>
            <button class="wide" disabled={!secret || busy || !!wait}>Sign in</button>
          </form>
        {/if}
      </div>
    {/if}
    {#if inApp && !who}<div class="par"><Parents plain /></div>{/if}
  </main>
</div>
<style>
  .pick { background: var(--bg) } main { position: relative; min-height: 100dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px 20px calc(24px + env(safe-area-inset-bottom)) }
  .ask { font-size: clamp(2.100rem, 7vmin, 3.800rem); font-weight: 600; margin-bottom: clamp(20px, 5vmin, 48px); letter-spacing: -.01em } .scenic.dark .ask, .scenic.dark .name { color: #fff }
  .faces { display: flex; flex-wrap: wrap; justify-content: center; gap: clamp(18px, 4vmin, 44px); max-width: 1000px } .faces li { animation: pop .5s calc(var(--i) * 70ms) backwards cubic-bezier(.2, 1.4, .5, 1) }
  .faces button { display: grid; justify-items: center; gap: 12px; border-radius: 30px }
  .face { display: block; width: clamp(110px, 24vmin, 200px); padding: 7px; background: #fff; border-radius: 50%; box-shadow: 0 10px 26px rgb(20 40 70 / .22); transition: translate .25s cubic-bezier(.2, 1.6, .5, 1) } .many .face { width: clamp(92px, 18vmin, 150px) }
  .faces button:hover .face, .faces button:focus-visible .face { translate: 0 -8px } .faces button:active .face { translate: 0 2px }
  .name { font-size: clamp(1.200rem, 3.400vmin, 1.900rem); font-weight: 600 }
  .panel { position: relative; width: min(360px, 100%); padding: 30px 28px 28px; background: var(--card); border-radius: calc(var(--r) + 4px); box-shadow: 0 18px 50px rgb(15 30 55 / .24); display: flex; flex-direction: column; align-items: center; text-align: center; animation: pop .35s cubic-bezier(.2, 1.2, .5, 1) }
  .panel h1 { margin-top: 12px; font-size: 1.700rem; font-weight: 600; line-height: 1.15 } .leave { position: absolute; left: 14px; top: 14px; width: 48px; height: 48px; display: grid; place-items: center; border-radius: 50%; color: var(--soft) } .leave:hover { background: color-mix(in srgb, var(--ink) 8%, transparent) }
  .hint { margin-top: 10px; color: var(--soft); line-height: 1.5 }
  .dots { display: flex; gap: 14px; margin: 20px 0 6px; min-height: 18px } .dots i { width: 18px; height: 18px; border-radius: 50%; box-shadow: inset 0 0 0 2.500px var(--soft); transition: .15s } .dots i.on { background: var(--accent); box-shadow: none; scale: 1.1 }
  .shake { animation: shake .4s } .msg { min-height: 1.500em; color: var(--soft); font-size: 1rem } .bad { color: var(--accent); font-weight: 600 }
  .oops { margin-top: 24px; padding: 10px 20px; background: var(--card); border-radius: 99px; font-weight: 600 }
  .pad { margin-top: 14px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; width: 100% } .pad button { height: clamp(54px, 9vh, 66px); border-radius: calc(var(--r) * .7); font-size: 1.600rem; font-weight: 600; background: color-mix(in srgb, var(--ink) 7%, var(--card)); display: grid; place-items: center; transition: background .12s, scale .12s } .pad button:hover { background: color-mix(in srgb, var(--ink) 13%, var(--card)) } .pad button:active { scale: .95 }
  .pad .ok { background: var(--accent); color: var(--on) } .pad .ok:hover { background: var(--accent) } .pad .aux { background: none; color: var(--soft) } button:disabled { cursor: default } .pad button:disabled { opacity: .45 }
  form { width: 100%; margin-top: 18px } input { width: 100%; height: 52px; padding: 0 16px; border-radius: calc(var(--r) * .7); border: 1.500px solid var(--line); background: var(--bg); text-align: center } input:focus { border-color: var(--accent); outline: none } .wide { width: 100%; height: 50px; margin-top: 8px; border-radius: calc(var(--r) * .7); background: var(--accent); color: var(--on); font-weight: 650 } .wide:disabled { opacity: .5 }
  .par { position: absolute; right: 18px; bottom: calc(14px + env(safe-area-inset-bottom)) } .scenic .par { color: #fff }
  @keyframes pop { from { opacity: 0; scale: .9; translate: 0 10px } } @keyframes shake { 20%, 60% { translate: -9px } 40%, 80% { translate: 9px } }
</style>
