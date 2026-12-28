<script lang="ts">
  import Icon from '../lib/Icon.svelte';
  import { SECTION_NAMES } from './copy.ts';
  let { item, look, open, fav, i = 0, blocked = false }: { item: any; look: string; open: (id: string) => void; fav: (x: any) => void; i?: number; blocked?: boolean } = $props();
  let broken = $state(false);
</script>
<article class="card {look} s-{item.section}" class:blocked style:--i={Math.min(i, 12)}>
  <button class="go" onclick={() => open(item.id)} disabled={blocked}>
    <span class="art">{#if item.book}<span class="cover"><img src="/api/kid/thumb/{item.id}" alt="" onerror={(e) => ((e.currentTarget as HTMLElement).style.display = 'none')} /></span>{:else if item.thumb && !broken}<img src="/api/kid/thumb/{item.id}" alt="" onerror={() => (broken = true)} />{:else}<Icon name={item.section} size="42%" weight={1.3} />{/if}</span>
    <span class="txt"><span class="title">{item.title}</span>{#if look !== 'g3' && look !== 'g6'}<span class="sub">{blocked ? 'Used up for today' : look === 'g14' ? SECTION_NAMES[item.section] : item.description || SECTION_NAMES[item.section]}</span>{/if}</span>
  </button>
  <button class="fav" class:on={item.favorite} onclick={() => fav(item)} aria-pressed={item.favorite} aria-label="{item.favorite ? 'Remove' : 'Add'} {item.title} {item.favorite ? 'from' : 'to'} favorites"><Icon name={item.favorite ? 'heartFull' : 'heart'} size={look === 'g3' ? 32 : look === 'g14' ? 17 : 22} weight={2} /></button>
</article>
<style>
  .card { position: relative; min-width: 0; animation: in .45s calc(var(--i) * 35ms) backwards cubic-bezier(.2, 1, .4, 1) }
  .go { display: flex; flex-direction: column; width: 100%; text-align: left; background: var(--card); border-radius: var(--r); overflow: hidden; height: 100% }
  .art { width: 100%; flex: none; display: grid; place-items: center; aspect-ratio: 8 / 5; background: var(--s1); color: var(--s2); overflow: hidden } .art img { width: 100%; height: 100%; object-fit: cover; display: block; transition: scale .4s }
    .txt { display: block; width: 100%; padding: 12px 16px 15px } .title, .sub { display: block } .title { font-weight: 600; line-height: 1.25 } .sub { margin-top: 3px; font-size: .84rem; line-height: 1.4; color: var(--soft); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden }
  .cover { position: relative; display: grid; place-items: center; height: 76%; aspect-ratio: 3 / 4; border-radius: 4px 10px 10px 4px; background: linear-gradient(90deg, #7d4300 0 9%, #a65f0e 9% 12%, #b96d18 12%); box-shadow: 5px 5px 0 -1px #fff, 6px 6px 0 #e0c79c, 0 12px 22px rgb(90 50 0 / .3) } .cover img { width: 46%; height: auto; margin-left: 9%; padding: 5px; border-radius: 9px; background: #fff } .g14 .cover { box-shadow: none; border-radius: 2px 4px 4px 2px } .g14 .cover img { padding: 1px; border-radius: 3px }
  .fav { position: absolute; right: 10px; top: 10px; width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%; background: rgb(255 255 255 / .92); color: #4a5b6c; transition: scale .2s } .fav.on { color: #d8344c } .fav:active { scale: .85 }
  .blocked { opacity: .55 } .blocked .go { cursor: default }
  .g3 .go { border: 8px solid var(--card); box-shadow: 0 10px 0 rgb(20 60 60 / .16); transition: translate .15s, box-shadow .15s } .g3 .go:active { translate: 0 7px; box-shadow: 0 3px 0 rgb(20 60 60 / .16) } .g3 .art { border-radius: 28px } .g3 .txt { padding: 10px 8px 8px; text-align: center } .g3 .title { font-size: clamp(1.200rem, 3vmin, 1.700rem) } .g3 .fav { width: 60px; height: 60px; right: 18px; top: 18px }
  .g6 .go { border: 5px solid var(--card); box-shadow: 0 7px 0 rgb(10 60 70 / .22); transition: translate .15s, box-shadow .15s } .g6 .go:active { translate: 0 5px; box-shadow: 0 2px 0 rgb(10 60 70 / .22) } .g6 .art { border-radius: 20px } .g6 .txt { padding: 9px 10px 8px } .g6 .title { font-size: 1.250rem } .g6 .fav { width: 50px; height: 50px; right: 13px; top: 13px }
  .g8 .go { box-shadow: 0 1px 2px rgb(18 48 63 / .1), 0 8px 22px -12px rgb(18 48 63 / .35); transition: translate .2s } .g8 .go:hover:enabled { translate: 0 -3px } .g8 .go:hover img { scale: 1.05 } .g8 .title { font-size: 1.040rem }
  .g11 .go { border: 1px solid var(--line); transition: border-color .15s } .g11 .go:hover:enabled { border-color: var(--accent) } .g11 .txt { padding: 11px 14px 13px } .g11 .fav { opacity: 0; transition: opacity .15s } .g11:hover .fav, .g11 .fav.on, .g11 .fav:focus-visible { opacity: 1 }
  .g14 .go { flex-direction: row; align-items: center; gap: 14px; background: none; border-radius: var(--r); padding: 7px 56px 7px 7px } .g14 .go:hover:enabled { background: color-mix(in srgb, var(--ink) 6%, transparent) } .g14 .art { width: 68px; flex: none; border-radius: 5px } .g14 .txt { padding: 0; min-width: 0 } .g14 .title { font-size: .94rem; font-weight: 550 } .g14 .sub { font-size: .8rem; margin-top: 1px } .g14 .fav { top: 50%; right: 6px; translate: 0 -50%; background: none; color: var(--soft) } .g14 .fav.on { color: var(--accent) }
  @media (max-width: 760px) { .g6 .title { font-size: 1.05rem } .g6 .fav { width: 44px; height: 44px; right: 8px; top: 8px } .g6 .txt { padding: 7px 6px 5px } }
  @media (hover: none) { .g11 .fav { opacity: 1 } }
  @keyframes in { from { opacity: 0; translate: 0 16px } }
</style>
