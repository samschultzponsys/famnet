<script lang="ts">
  import { onDestroy } from 'svelte'; import Avatar from '../lib/Avatar.svelte'; import Icon from '../lib/Icon.svelte'; import { ask, hoursText, mins, run } from './ui.svelte.ts';
  let data = $state<any>(null), adding = $state<number | null>(null), waiting = $state(0), devices = $state(-1), now = $state(new Date());
  const load = async () => { if (document.hidden) return; const d = await run('admin/overview'); if (d) data = d; now = new Date(); };
  load(); run('admin/content').then((c) => (waiting = c?.filter((x: any) => !x.approved && !x.error).length ?? 0)); run('admin/devices').then((d) => (devices = d?.length ?? -1));
  const t = setInterval(load, 5000); onDestroy(() => clearInterval(t));
  async function pause() { await run('admin/pause', 'POST', { paused: !data.paused }, data.paused ? 'Everyone can play again.' : 'Paused. Their work is being saved.'); load(); }
  async function add(k: any, minutes: number) { adding = null; await run(`admin/profiles/${k.id}/add-time`, 'POST', { minutes }, `${k.nickname} has ${mins(minutes)} more.`); load(); }
  async function end(k: any) { if (await ask(`End ${k.nickname}'s day?`, `${k.nickname} sees a goodnight screen until tomorrow. Adding time brings FamNet back.`, 'End for today', false)) { await run(`admin/profiles/${k.id}/end`, 'POST', {}); load(); } }
  const minute = $derived(now.getHours() * 60 + now.getMinutes());
  function status(k: any) { const s = k.state, m = Math.ceil((s.remaining ?? 0) / 60); if (s.reason === 'paused') return 'Paused'; if (s.reason === 'ended') return 'Ended for today'; if (s.reason === 'limit') return 'Time used up'; if (s.reason === 'hours') return s.opensAt ? `Closed until ${new Date(s.opensAt).toLocaleString([], { weekday: new Date(s.opensAt).toDateString() === now.toDateString() ? undefined : 'short', hour: 'numeric', minute: '2-digit' })}` : 'Closed'; return s.remaining === null ? 'No limit today' : `${mins(m)} left`; }
</script>
<div class="head"><h1>Overview</h1>{#if data?.kids.length}<button class="btn {data.paused ? 'pri' : ''}" onclick={pause}><Icon name={data.paused ? 'play' : 'pause'} size={19} weight={2.2} />{data.paused ? 'Resume everyone' : 'Pause everyone'}</button>{/if}</div>
{#if data}
  {#if waiting}<a class="note alert" href="#/content"><Icon name="eye" size={20} /><span class="grow">{waiting === 1 ? '1 item is' : `${waiting} items are`} waiting for your approval. Kids can't see {waiting === 1 ? 'it' : 'them'} yet.</span><Icon name="forward" size={18} /></a>{/if}
  {#if !data.kids.length}<div class="card first"><h2>Start with your kids</h2><p class="soft">Add each kid with a birthday. FamNet suggests an age group, and you can change anything after that. Then add their devices.</p><a class="btn pri" href="#/kids/new"><Icon name="plus" size={19} />Add a kid</a></div>
  {:else}
    {#if devices === 0}<a class="note alert" href="#/devices"><Icon name="device" size={20} /><span class="grow">No devices yet. Add one so your kids can get in.</span><Icon name="forward" size={18} /></a>{/if}
    <ul class="kids">{#each data.kids as k (k.id)}{@const h = k.settings.hours[now.getDay()]}
      <li class="card kid"><div class="who"><a href="#/kids/{k.id}" class="row"><Avatar name={k.avatar} size={52} /><span><h2>{k.nickname}</h2><span class="soft small">{#if k.online}<i class="live"></i>On FamNet now{:else}Not on FamNet{/if}</span></span></a></div>
        <div class="day"><div class="line"><b class:stop={!k.state.allowed}>{status(k)}</b><span class="soft small">{mins(Math.round(k.state.used / 60))} used{k.state.total ? ` of ${mins(Math.round(k.state.total / 60))}` : ''}</span></div>
          <div class="strip" role="img" aria-label={h ? `${hoursText(h)} today` : 'Closed today'}>{#if h}<i class="open" style:left="{h[0] / 14.4}%" style:width="{(h[1] - h[0]) / 14.4}%"></i>{/if}<i class="now" style:left="{minute / 14.4}%"></i></div>
          <div class="line small soft"><span>{h ? hoursText(h) : 'Closed today'}</span></div></div>
        <div class="acts">{#if adding === k.id}<div class="row">{#each [15, 30, 60] as m}<button class="btn sm" onclick={() => add(k, m)}>+{m} min</button>{/each}<button class="btn quiet sm" onclick={() => (adding = null)} aria-label="Cancel"><Icon name="x" size={17} /></button></div>{:else}<button class="btn sm" onclick={() => (adding = k.id)}><Icon name="plus" size={17} weight={2.2} />Add time</button>{#if k.state.allowed}<button class="btn sm quiet" onclick={() => end(k)}><Icon name="moon" size={17} />End for today</button>{/if}{/if}</div>
        {#if k.suggestedGroup}<a class="note sug" href="#/kids/{k.id}">{k.nickname} is {k.age} now. See what moving to the next age group would change.</a>{/if}</li>{/each}</ul>{/if}
{/if}
<style>
  .alert { display: flex; align-items: center; gap: 12px; text-decoration: none; margin-bottom: 16px; font-weight: 550 } .first { padding: 32px; display: grid; gap: 12px; justify-items: start; max-width: 560px } .kids { display: grid; gap: 14px } .kid { display: grid; grid-template-columns: minmax(170px, 1fr) minmax(200px, 1.6fr) auto; gap: 14px 30px; align-items: center; padding: 18px 20px } .who a { text-decoration: none; gap: 14px; flex-wrap: nowrap } .live { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: #2ea56b; margin-right: 7px }
  .line { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap } .line b { font-weight: 650 } .stop { color: var(--soft) } .strip { position: relative; height: 10px; border-radius: 99px; background: color-mix(in srgb, var(--ink) 9%, transparent); margin: 9px 0 7px } .open { position: absolute; top: 0; bottom: 0; border-radius: 99px; background: color-mix(in srgb, var(--accent) 45%, transparent) } .now { position: absolute; top: 50%; translate: -50% -50%; width: 18px; height: 18px; border-radius: 50%; background: var(--sun); border: 3px solid var(--card) }
  .acts { display: flex; gap: 6px; justify-content: flex-end } .sug { grid-column: 1 / -1; text-decoration: none; font-weight: 550 } @media (max-width: 860px) { .kid { grid-template-columns: minmax(0, 1fr) } .acts { justify-content: flex-start } }
</style>
