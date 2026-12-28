<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from 'svelte'; import { api, ApiError } from '../lib/api.ts'; import { ACCENTS } from '../../../shared/avatars.ts';
  import Avatar from '../lib/Avatar.svelte'; import Icon from '../lib/Icon.svelte'; import Scene from '../lib/Scene.svelte'; import Card from './Card.svelte'; import Player from './Player.svelte'; import Rest from './Rest.svelte'; import Sun from './Sun.svelte'; import Stuff from './Stuff.svelte'; import Parents from './Parents.svelte'; import Hits from './Hits.svelte';
  import { doneText, leftText, SECTION_NAMES, warnText, young } from './copy.ts'; import { Line } from './live.svelte.ts';
  let { me = $bindable(), sysDark, gone, reload }: { me: any; sysDark: boolean; gone: (device: boolean) => void; reload: () => void } = $props();

  const look = $derived<string>(me.look), little = $derived(young(look)), side = $derived(look === 'g11' || look === 'g14');
  const dark = $derived(me.mode === 'dark' || (me.mode === 'auto' && sysDark)), accent = $derived(little ? '' : `a-${me.accent ?? (look === 'g8' ? 'coral' : look === 'g11' ? 'mint' : 'sky')}`);

  let items = $state<any[] | null>(null), recent = $state<string[]>([]), today = $state<string[]>([]), route = $state(parse()), menu = $state(false), toast = $state<{ text: string; sun?: boolean } | null>(null), resting = $state(false), restart = $state(0), now = $state<{ title: string; section: string } | null>(null), address = $state(''), missing = $state('');
  let player = $state<Player>(), field = $state<HTMLInputElement>(), found = $state<string[] | null>(null), tt: ReturnType<typeof setTimeout>;
  const byId = $derived(new Map((items ?? []).map((i) => [i.id, i]))), sections = $derived(Object.keys(SECTION_NAMES).filter((s) => items?.some((i) => i.section === s))), favorites = $derived((items ?? []).filter((i) => i.favorite)), lately = $derived(recent.map((id) => byId.get(id)).filter(Boolean)), picks = $derived(today.map((id) => byId.get(id)).filter(Boolean));
  const rest_ = $derived([...lately, ...(items ?? []).filter((i) => !recent.includes(i.id))].filter((i) => !today.includes(i.id))), stuffName = $derived(me.myStuff ? 'My Stuff' : 'Favorites'), stuffIcon = $derived(me.myStuff ? 'mystuff' : 'heart');
  let ask = $state('');
  const lookUp = (e: SubmitEvent) => { e.preventDefault(); if (ask.trim()) go(`/find?q=${encodeURIComponent(ask.trim())}`); };

  function parse() {
    const p = location.pathname, m = /^\/site\/([a-z0-9-]+)\/?(.*)$/.exec(p);
    if (m) return { at: 'site', id: m[1], path: m[2], q: '' };
    if (/^\/s\/[a-z]+$/.test(p)) return { at: 'section', id: p.slice(3), path: '', q: '' };
    if (p === '/stuff') return { at: 'stuff', id: '', path: '', q: '' };
    if (p === '/find') return { at: 'find', id: '', path: '', q: new URLSearchParams(location.search).get('q') ?? '' };
    return { at: 'home', id: '', path: '', q: '' };
  }
  const go = (u: string) => { if (u !== location.pathname + location.search) history.pushState(null, '', u); sync(); };
  function sync() { route = parse(); menu = false; missing = ''; if (route.at !== 'site') { now = null; line.open = null; fetchHome(); } line.beat(); if (route.at !== 'site') scrollTo(0, 0); }
  const open = (id: string) => go(`/site/${id}/`);
  function say(text: string, sun = false) { clearTimeout(tt); toast = { text, sun }; tt = setTimeout(() => (toast = null), sun ? 9000 : 4500); }

  async function fetchHome() { try { const r = await api('kid/home'); items = r.items; recent = r.recent; today = r.discoveries; } catch (e) { fail(e as ApiError); } }
  function fail(e: ApiError) { if (e.status === 401) gone(e.code === 'device'); else if (e.code !== 'time' && e.status !== 0) say(e.message); }
  async function fav(i: any) { i.favorite = !i.favorite; items = [...items!]; try { await api(`kid/favorite/${i.id}`, i.favorite ? 'PUT' : 'DELETE'); } catch (e) { i.favorite = !i.favorite; items = [...items!]; fail(e as ApiError); } }

  const line = new Line({ gone: (d) => gone(d), refresh: async () => { const n = await api('kid/me').catch(() => null); if (!n) return; if (n.look !== me.look) return reload(); me = n; await fetchHome(); if (route.at === 'site' && items && !byId.has(route.id)) { say("That one isn't on your FamNet any more."); go('/'); } } });
  onMount(() => { line.start(untrack(() => me.state)); if (me.state.allowed) fetchHome(); else resting = true; }); onDestroy(() => line.stop());

  // Time: warn at ten and two minutes, let the page save, then night falls.
  let warned = Infinity;
  $effect(() => {
    const l = line.left, s = line.state; if (!s) return;
    if (s.allowed && l !== null) for (const m of [10, 2]) { if (l <= m * 60 && l > m * 60 - 45 && warned > m) { warned = m; say(warnText(look, m), true); } } if (l === null || l > 660) warned = Infinity;
    if (!s.allowed && !resting) untrack(() => rest()); else if (s.allowed && resting) { resting = false; untrack(() => fetchHome()); }
  });
  $effect(() => { if (now && line.state?.blockedSections.includes(now.section)) untrack(async () => { const n = SECTION_NAMES[now!.section]; await player?.pause(); go('/'); say(little ? `That's enough ${n} for today. What's next?` : `You've used today's ${n} time.`); }); });
  async function rest() { if (route.at === 'site') await player?.pause(); if (!line.state?.allowed) { resting = true; menu = false; } }

  // --- address bar
  $effect(() => { address = route.at === 'site' ? byId.get(route.id)?.address ?? '' : route.at === 'section' ? `${route.id}.fam` : route.at === 'find' ? route.q : ''; });
  async function submit(e: SubmitEvent) {
    e.preventDefault(); const q = address.trim(); if (!q) return; field?.blur();
    try { const r = await api(`kid/go?q=${encodeURIComponent(q)}`); if (r.kind === 'open') open(r.id); else if (r.kind === 'section') go(`/s/${r.id}`); else if (r.kind === 'results') go(`/find?q=${encodeURIComponent(q)}`); else { go('/find'); found = []; missing = r.kind === 'outside' ? `${r.q} is not on FamNet` : `There's no ${r.q} here`; } } catch (x) { fail(x as ApiError); }
  }
  $effect(() => { if (route.at === 'find' && route.q) { found = null; api(`kid/go?q=${encodeURIComponent(route.q)}`).then((r) => (found = r.ids ?? [])).catch(() => (found = [])); } });
  function hotkeys(e: KeyboardEvent) { if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'l') && me.addressBar) { e.preventDefault(); tick().then(() => field?.select()); } if (e.key === 'Escape') menu = false; }
  async function leave() { if (route.at === 'site') await player?.pause(); await api('kid/signout', 'POST', {}).catch(() => {}); gone(false); }
  async function color(a: string) { me = { ...me, accent: a }; api('kid/accent', 'PUT', { accent: a }).catch(() => {}); }

  const total = $derived(line.state?.total ?? null), part = $derived(line.left === null ? 1 : Math.min(1, line.left / Math.max(60, total ?? line.left)));
  const list = $derived(route.at === 'section' ? (items ?? []).filter((i) => i.section === route.id) : route.at === 'find' ? (found ?? []).map((id) => byId.get(id)).filter(Boolean) : items ?? []);
  const hello = $derived.by(() => { const h = new Date().getHours(); return `Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}, ${me.nickname}`; });
  const title = $derived(route.at === 'section' ? SECTION_NAMES[route.id] : route.at === 'stuff' ? stuffName : route.at === 'find' ? missing || `Results for “${route.q}”` : '');
  const blocked = (i: any) => !!line.state?.blockedSections.includes(i.section);
</script>
<svelte:window onpopstate={sync} onkeydown={hotkeys} onclick={(e) => { if (menu && !(e.target as HTMLElement).closest('.who')) menu = false; }} />
<svelte:head><title>{now?.title ?? 'FamNet'}</title></svelte:head>

{#snippet grid(xs: any[])}<div class="grid">{#each xs as i, n (i.id)}<Card item={i} {look} {open} {fav} i={n} blocked={blocked(i)} />{/each}</div>{/snippet}
{#snippet nav(name: string, icon: string, url: string, on: boolean, sec = 'home')}<button class="nav s-{sec}" class:on aria-current={on ? 'page' : undefined} onclick={() => go(url)}><span class="ic"><Icon name={icon} size={little ? 34 : 20} weight={little ? 2 : 1.7} /></span><span>{name}</span></button>{/snippet}
{#snippet who()}<div class="who"><button class="me" onclick={() => (menu = !menu)} aria-expanded={menu} aria-label="{me.nickname}, menu"><Avatar name={me.avatar} size={little ? 60 : 34} />{#if side}<span>{me.nickname}</span>{/if}</button>
  {#if menu}<div class="menu"><div class="mtop"><Avatar name={me.avatar} size={52} /><div><b>{me.nickname}</b><span>{line.left === null ? 'No time limit today' : `${leftText(line.left)} left`}</span></div></div>
    {#if !little}<div class="colors" role="group" aria-label="Your color">{#each ACCENTS as a}<button class="a-{a}" class:dark class:on={accent === `a-${a}`} onclick={() => color(a)} aria-label={a} aria-pressed={accent === `a-${a}`}></button>{/each}</div>{/if}
    <button class="mitem" onclick={leave}><Icon name="users" size={little ? 28 : 20} />{little ? 'Someone else' : 'Switch person'}</button>{#if me.app}<Parents />{/if}</div>{/if}</div>{/snippet}
{#snippet chrome()}<div class="keys"><button onclick={() => history.back()} aria-label="Back"><Icon name="back" weight={little ? 2.6 : 2} size={little ? 30 : 22} /></button>{#if !little}<button onclick={() => history.forward()} aria-label="Forward"><Icon name="forward" weight={2} size={22} /></button>{/if}{#if look !== 'g3'}<button onclick={() => (route.at === 'site' ? restart++ : fetchHome())} aria-label="Refresh"><Icon name="refresh" weight={little ? 2.4 : 1.9} size={little ? 27 : 20} /></button>{/if}{#if route.at === 'site' || look === 'g8'}<button class="hm" onclick={() => go('/')} aria-label="Home"><Icon name="home" weight={little ? 2.4 : 1.9} size={little ? 30 : 21} /></button>{/if}</div>{/snippet}
{#snippet bar()}{#if me.addressBar}<form class="bar" onsubmit={submit} role="search"><Icon name="search" size={18} weight={2} /><label class="sr" for="addr">Search or type an address</label><input id="addr" bind:this={field} bind:value={address} placeholder="Search, or type a name like sand.fam" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" onfocus={(e) => e.currentTarget.select()} />{#if look === 'g14'}<kbd>Ctrl K</kbd>{/if}</form>{:else}<span class="bar none"></span>{/if}{/snippet}

{#if resting && line.state}{@const [a, b] = doneText(look, line.state)}
  <div class="look {look} {accent}" class:dark><Rest {look} title={a} text={b}><button class="swap" onclick={leave}><Icon name="users" size={20} />{little ? 'Someone else?' : 'Switch person'}</button>{#if me.app}<Parents plain />{/if}</Rest></div>
{:else}
<div class="look {look} {accent} at-{route.at}" class:dark class:side class:little>
  {#if little && route.at !== 'site'}<div class="sky"><Scene {look} night={dark} left={part} band /></div>{/if}
  {#if side}
    <aside><div class="brand">{@render who()}</div><nav aria-label="Sections">{@render nav('Home', 'home', '/', route.at === 'home')}{@render nav(stuffName, stuffIcon, '/stuff', route.at === 'stuff', 'mystuff')}<hr />{#each sections as s}{@render nav(SECTION_NAMES[s], s, `/s/${s}`, route.id === s, s)}{/each}</nav><Sun left={line.left} {part} {look} wide /></aside>
  {/if}
  <header class="top">
    {#if little && route.at !== 'site'}{@render who()}{#if look === 'g6'}<h1 class="hi">Hi, {me.nickname}!</h1>{/if}
    {:else}{@render chrome()}{#if little}<span class="ttl">{now?.title ?? ''}</span>{:else}{@render bar()}{/if}<Sun left={line.left} {part} {look} />{#if !side && !little}{@render who()}{/if}{#if side}<span class="phone">{@render who()}</span>{/if}{/if}
  </header>
  <main>
    {#if route.at === 'site'}
      <div class="stage"><Player bind:this={player} id={route.id} path={route.path} {go} {restart} opened={(x) => { now = x; line.open = route.id; line.beat(); }} kept={() => (me.myStuff ? '' : 'off')} outside={() => say(little ? 'That one is outside FamNet.' : "That link goes outside FamNet, so it doesn't open here.")} problem={(t) => { say(t); history.replaceState(null, '', '/'); sync(); }} /></div>
    {:else if !items}<div class="grid" aria-hidden="true">{#each Array(little ? 4 : 8) as _}<div class="ghost"></div>{/each}</div>
    {:else if !items.length}<div class="empty"><h2>{little ? 'Nothing here yet!' : 'Nothing here yet'}</h2><p>{little ? 'Ask a grown-up to add something fun.' : 'A parent can add sites and games for you in FamNet Admin.'}</p></div>
    {:else if route.at === 'home'}
      {#if look === 'g8'}<section class="hero"><Scene {look} night={dark} left={part} band /><div><h1>{hello}</h1><nav aria-label="Sections">{#each sections as s}<button class="chip" onclick={() => go(`/s/${s}`)}><Icon name={s} size={20} />{SECTION_NAMES[s]}</button>{/each}<button class="chip" onclick={() => go('/stuff')}><Icon name={stuffIcon} size={20} />{stuffName}</button></nav></div></section>{/if}
      {#if side}<h1 class="big">{hello}</h1>{/if}
      {#if picks.length}<section class="today"><h2><i></i>{look === 'g3' ? 'Today' : look === 'g6' ? 'Try these today!' : look === 'g8' ? 'Three to try today' : "Today's picks"}</h2>{@render grid(picks)}</section>{/if}
      {#if little}{@render grid(rest_)}
      {:else if items.length <= 8}{@render grid(rest_)}
      {:else}
        {#if lately.length}<section><h2>Jump back in</h2>{@render grid(lately.slice(0, look === 'g14' ? 6 : 4))}</section>{/if}
        {#each sections as s}<section><h2><button onclick={() => go(`/s/${s}`)}>{SECTION_NAMES[s]}<Icon name="forward" size={16} weight={2.2} /></button></h2>{@render grid(items.filter((i) => i.section === s).slice(0, 8))}</section>{/each}
      {/if}
    {:else if route.at === 'stuff'}<h1 class="big">{title}</h1><Stuff {look} arts={me.myStuff} {favorites} {grid} open={(id, slot) => go(`/site/${id}/${slot ? `#art=${slot}` : ''}`)} {say} />
    {:else}<h1 class="big">{title}</h1>{#if (route.id === 'library' || route.at === 'find' && little) && items.some((i) => i.book)}<form class="look-up" role="search" onsubmit={lookUp}><Icon name="search" size={22} weight={2} /><input bind:value={ask} aria-label="Search the books" placeholder={little ? 'What do you want to know?' : 'Search the books'} autocomplete="off" enterkeyhint="search" /><button disabled={!ask.trim()}>Search</button></form>{/if}{#if route.at === 'find' && missing}<p class="lead">FamNet only has what's kept on your family's server. Try a search instead.</p>{/if}{#if list.length}{@render grid(list)}{/if}{#if route.at === 'find' && route.q}{#key route.q}<Hits q={route.q} {little} others={list.length} waiting={!found} open={(b, p) => go(`/site/${b}/${p}`)} />{/key}{/if}{/if}
  </main>
  {#if little && route.at !== 'site'}<nav class="dock" aria-label="Sections">{@render nav('Home', 'home', '/', route.at === 'home')}{#if look === 'g6'}{#each sections.slice(0, 4) as s}{@render nav(SECTION_NAMES[s], s, `/s/${s}`, route.id === s, s)}{/each}{/if}{@render nav(me.myStuff ? (look === 'g3' ? 'Mine' : 'My Stuff') : 'Favorites', me.myStuff ? 'mystuff' : 'heartFull', '/stuff', route.at === 'stuff', 'studio')}</nav>
  {:else if side && route.at !== 'site'}<nav class="dock tabs" aria-label="Sections">{@render nav('Home', 'home', '/', route.at === 'home')}{#each sections.slice(0, 3) as s}{@render nav(SECTION_NAMES[s], s, `/s/${s}`, route.id === s, s)}{/each}{@render nav(stuffName, stuffIcon, '/stuff', route.at === 'stuff')}</nav>{/if}
  {#if toast}<div class="toast" role="status">{#if toast.sun}<i class="tsun"></i>{/if}{toast.text}</div>{/if}
  {#if line.offline}<div class="cover"><Rest {look} title={little ? 'Oh! FamNet got lost.' : "Can't reach FamNet"} text={little ? 'It will come back all by itself.' : 'Check the Wi-Fi. This comes back by itself.'}>{#if me.app}<Parents plain />{/if}</Rest></div>{/if}
</div>
{/if}
<style>
  .look { background: var(--bg); --pad: clamp(16px, 3.500vw, 44px); --top: 64px } main { position: relative }
  .sky { position: fixed; inset: 0 } .cover { position: fixed; inset: 0; z-index: 50 }
  .top { position: sticky; top: 0; z-index: 10; height: var(--top); display: flex; align-items: center; gap: 12px; padding: 0 var(--pad); background: var(--bar); border-bottom: 1px solid var(--line) }
  .keys { display: flex; gap: 2px } .keys button { width: 44px; height: 44px; display: grid; place-items: center; border-radius: calc(var(--r) * .7); color: var(--ink) } .keys button:hover { background: color-mix(in srgb, var(--ink) 8%, transparent) } .keys button:active { scale: .93 }
  .bar { flex: 1; min-width: 0; max-width: 720px; height: 42px; display: flex; align-items: center; gap: 10px; padding: 0 14px; border-radius: 99px; background: color-mix(in srgb, var(--ink) 6%, var(--bar)); color: var(--soft); border: 1.500px solid transparent } .bar:focus-within { border-color: var(--accent); background: var(--card) } .bar.none { background: none } .bar input { flex: 1; min-width: 0; border: 0; background: none; color: var(--ink); outline: none; text-overflow: ellipsis } .bar input::placeholder { color: var(--soft); opacity: 1 }
  kbd { font: 500 .72rem/1 var(--font); padding: 4px 6px; border: 1px solid var(--line); border-radius: 4px }
  .grid { display: grid; gap: 20px; grid-template-columns: repeat(auto-fill, minmax(min(230px, 100%), 1fr)) } .ghost { aspect-ratio: 8 / 6.600; border-radius: var(--r); background: color-mix(in srgb, var(--card) 55%, transparent); animation: fade 1s infinite alternate } @keyframes fade { to { opacity: .5 } }
  .stage { position: fixed; inset: var(--top) 0 0 0 } .empty { text-align: center; padding: 12vh 20px; max-width: 34ch; margin: auto } .empty h2 { font-size: 1.600rem } .empty p, .lead { margin-top: 8px; color: var(--soft); line-height: 1.5 } .lead { margin: -8px 0 24px }
  .big { font-size: clamp(1.600rem, 4vw, 2.100rem); font-weight: 650; letter-spacing: -.02em; line-height: 1.15; margin-bottom: 22px; text-wrap: balance } h2 { font-size: 1.120rem; font-weight: 650; margin-bottom: 14px } h2 button { display: inline-flex; align-items: center; gap: 6px; font-weight: inherit; border-radius: 6px } h2 button:hover { color: var(--accent) } section + section, .big + section { margin-top: 0 } main > section:not(.hero) { margin-bottom: 38px }

  .who { position: relative } .me { display: flex; align-items: center; gap: 10px; border-radius: 99px; min-width: 44px; min-height: 44px; justify-content: center; font-weight: 600 }
  .menu { position: absolute; z-index: 30; right: 0; top: calc(100% + 10px); width: 268px; padding: 16px; background: var(--card); color: var(--ink); border-radius: calc(var(--r) * .5 + 8px); box-shadow: 0 0 0 1px var(--line), 0 18px 44px rgb(10 20 40 / .28); animation: drop .16s ease-out } @keyframes drop { from { opacity: 0; translate: 0 -8px } } .mtop { display: flex; gap: 12px; align-items: center } .mtop b, .mtop span { display: block } .mtop b { font-size: 1.120rem; font-weight: 650 } .mtop span { color: var(--soft); font-size: .92rem; margin-top: 1px }
  .colors { display: flex; justify-content: space-between; margin: 16px 0 8px } .colors button { width: 32px; height: 32px; border-radius: 50%; background: var(--accent) } .colors .on { box-shadow: 0 0 0 3px var(--card), 0 0 0 5.500px var(--accent) } .mitem { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; margin-top: 12px; padding: 0 12px; border-radius: calc(var(--r) * .5); font-weight: 600; background: color-mix(in srgb, var(--ink) 7%, transparent) } .mitem:hover { background: color-mix(in srgb, var(--ink) 12%, transparent) }
  .toast { position: fixed; z-index: 40; left: 50%; bottom: calc(28px + env(safe-area-inset-bottom)); translate: -50% 0; width: max-content; max-width: calc(100vw - 32px); display: flex; align-items: center; gap: 12px; padding: 13px 22px; border-radius: 99px; background: var(--ink); color: var(--bg); font-weight: 600; box-shadow: 0 10px 30px rgb(10 20 40 / .35); animation: rise .35s cubic-bezier(.2, 1.3, .5, 1) } .tsun { flex: none; width: 20px; height: 20px; border-radius: 50%; background: #ffc52e } @keyframes rise { from { opacity: 0; translate: -50% 24px } }
  .today { position: relative } .today h2 { display: flex; align-items: center; gap: 10px } .today h2 i { width: 18px; height: 18px; border-radius: 50%; background: #ffc52e; box-shadow: 0 0 0 5px rgb(255 197 46 / .3) } .little .today { padding: clamp(14px, 2.6vmin, 26px); margin-bottom: clamp(20px, 4vmin, 40px); border-radius: 48px; background: color-mix(in srgb, var(--bar) 45%, transparent) } .little .today h2 { justify-content: center; font-size: 1.5rem; font-weight: 600; margin-bottom: 18px } .g6.dark .today h2, .g3.dark .today h2 { color: #fff } @media (min-width: 760px) { .g3 .today .grid, .g6 .today .grid { grid-template-columns: repeat(3, minmax(0, 380px)) } }
  .little .big { text-align: center } .g11 .today .grid, .g8 .today .grid { grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr)) }
  .look-up { display: flex; align-items: center; gap: 12px; max-width: 620px; height: 58px; padding: 0 7px 0 18px; margin-bottom: 30px; border-radius: 99px; background: var(--card); color: var(--soft); box-shadow: 0 0 0 1.5px var(--line) } .look-up:focus-within { box-shadow: 0 0 0 2.5px var(--accent) } .look-up input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: var(--ink) } .look-up input::placeholder { color: var(--soft); opacity: 1 } .look-up button { height: 44px; padding: 0 20px; border-radius: 99px; background: var(--accent); color: var(--on); font-weight: 600 } .look-up button:disabled { opacity: .45 } .little .look-up { margin-inline: auto; font-size: 1.2rem }
  .swap { display: inline-flex; align-items: center; gap: 10px; margin-top: 30px; min-height: 48px; padding: 0 22px; border-radius: 99px; font-weight: 600; background: color-mix(in srgb, currentColor 16%, transparent) } .swap:hover { background: color-mix(in srgb, currentColor 26%, transparent) }

  /* 3-7: the sky is the page. A picture grid and a dock of big buttons. */
  .little:not(.at-site) .top { position: relative; background: none; border: 0; height: auto; padding-top: 18px } .little .menu { left: 0; right: auto; width: 290px } .little .me { padding: 5px; background: #fff } .little .hi { font-size: clamp(1.700rem, 4.500vmin, 2.500rem); font-weight: 600 } .g6.dark .hi, .g3.dark .big, .g6.dark .big, .little.dark .empty { color: #fff }
  .little main { max-width: 1240px; margin: auto; padding: clamp(24px, 6vmin, 56px) var(--pad) 170px } .little .big { font-size: clamp(1.900rem, 5vmin, 2.800rem); letter-spacing: -.01em } .little .lead { color: var(--ink); font-size: 1.250rem }
  .little .grid { justify-content: center } .g3 .grid { grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 380px)); gap: clamp(20px, 3.500vmin, 36px) } .g6 .grid { grid-template-columns: repeat(auto-fit, minmax(min(240px, 44%), 300px)); gap: clamp(14px, 2.600vmin, 26px) }
  .dock { position: fixed; z-index: 20; left: 50%; translate: -50% 0; bottom: calc(16px + env(safe-area-inset-bottom)); display: flex; gap: 8px; padding: 10px; border-radius: 34px; background: var(--bar); box-shadow: 0 12px 34px rgb(10 40 60 / .3); max-width: calc(100vw - 20px) } .little .nav { display: grid; justify-items: center; gap: 4px; padding: 6px 10px 4px; border-radius: 24px; font-weight: 600; font-size: .98rem; min-width: 84px } .little .ic { display: grid; place-items: center; width: 62px; height: 62px; border-radius: 50%; background: var(--s1); color: var(--s2); transition: scale .2s cubic-bezier(.2, 1.600, .5, 1) } .little .nav:hover .ic { scale: 1.08 } .little .nav:active .ic { scale: .92 } .little .nav.on { background: color-mix(in srgb, var(--ink) 10%, transparent) }
  .little.at-site { --top: 76px } .little.at-site main { padding: 0 } .little .keys { gap: 8px } .little .keys button { width: 56px; height: 56px; border-radius: 50%; background: color-mix(in srgb, var(--ink) 8%, transparent) } .little .keys .hm { background: var(--accent); color: var(--on) } .ttl { flex: 1; font-size: 1.300rem; font-weight: 600; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
  .g3 .nav { min-width: 108px } .g3 .ic { width: 74px; height: 74px } .little .toast { font-size: 1.250rem; padding: 16px 28px; bottom: calc(150px + env(safe-area-inset-bottom)); background: #fff; color: #203a57 } .little.at-site .toast { bottom: 30px }

  /* 8-10: a horizon to explore, then shelves. */
  .g8 main { max-width: 1320px; margin: auto; padding: 22px var(--pad) 60px } .g8.at-site main { padding: 0; max-width: none } .hero { position: relative; overflow: hidden; border-radius: 26px; min-height: clamp(230px, 34vh, 330px); display: flex; align-items: flex-end; margin-bottom: 34px; color: #fff } .hero > div:last-child { position: relative; padding: clamp(20px, 3vw, 34px); width: 100%; align-self: stretch; display: flex; flex-direction: column; justify-content: space-between } .hero h1 { font-size: clamp(1.700rem, 4.200vw, 2.900rem); font-weight: 650; letter-spacing: -.03em; line-height: 1.1; text-shadow: 0 2px 14px rgb(10 30 50 / .4) } .hero nav { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px } .chip { display: flex; align-items: center; gap: 9px; min-height: 46px; padding: 0 18px 0 14px; border-radius: 99px; background: #fff; color: #12303f; font-weight: 550; transition: translate .15s } .chip:hover { translate: 0 -2px }

  /* 11-16: sidebar, quiet surfaces, one accent. */
  .side { padding-left: 232px } .side.at-site { padding-left: 0 } aside { position: fixed; inset: 0 auto 0 0; width: 232px; display: flex; flex-direction: column; gap: 14px; padding: 14px 12px 18px; background: var(--bar); border-right: 1px solid var(--line); z-index: 15 } .side.at-site aside { display: none } aside nav { flex: 1; overflow: auto } aside hr { border: 0; border-top: 1px solid var(--line); margin: 10px 8px } aside .me { width: 100%; justify-content: flex-start; padding: 6px 8px; border-radius: var(--r) } aside .me:hover { background: color-mix(in srgb, var(--ink) 6%, transparent) } aside .menu { left: 0; right: auto }
  .side .nav { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 44px; padding: 0 12px; border-radius: var(--r); font-weight: 550; color: var(--soft) } .side .nav:hover { color: var(--ink) } .side .nav.on { color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent) } .side main { padding: 30px var(--pad) 60px; max-width: 1280px } .side.at-site main { padding: 0; max-width: none } .side .bar { border-radius: var(--r) } .phone { display: none } .tabs { display: none }
  .side:not(.at-site) .top :global(.sun) { display: none }
  .g14 { --top: 54px; font-size: .95rem } .g14 .nav { min-height: 38px } .g14 .bar { height: 36px } .g14 .grid { gap: 2px 18px; grid-template-columns: repeat(auto-fill, minmax(min(290px, 100%), 1fr)) } .g14 .big { font-size: 1.500rem; margin-bottom: 20px } .g14 h2 { font-size: .95rem; margin-bottom: 8px } .g14 main > section { margin-bottom: 28px } .g14 .ghost { aspect-ratio: auto; height: 58px }

  @media (max-width: 760px) {
    .look { --pad: 14px } .top { gap: 6px } .side { padding-left: 0; padding-bottom: 76px } .side.at-site { padding-bottom: 0 } aside { display: none } .phone { display: block } .side .tabs { display: flex; left: 0; right: 0; bottom: 0; translate: none; max-width: none; border-radius: 0; padding: 6px 6px calc(6px + env(safe-area-inset-bottom)); gap: 0; box-shadow: none; border-top: 1px solid var(--line) } .tabs .nav { flex: 1; flex-direction: column; justify-content: center; gap: 3px; min-height: 50px; padding: 0 2px; font-size: .74rem; min-width: 0 } .tabs .nav.on { background: none } .phone .me span { display: none } .side .toast { bottom: 96px }
    .g8 .keys button:nth-child(2), .side .keys button:nth-child(2) { display: none } .keys button { width: 42px } kbd { display: none }
    .g6 .grid, .g8 .grid, .g11 .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px } .g3 .grid { grid-template-columns: 1fr } .dock:not(.tabs) { gap: 2px; padding: 8px } .g6 .nav { min-width: 0; flex: 1; padding: 6px 5px; font-size: .86rem } .g6 .ic { width: 52px; height: 52px } .hero { border-radius: 20px }
  }
  @media (max-width: 420px) { .side:not(.at-site) .keys, .g8:not(.at-site) .keys { display: none } }
</style>
