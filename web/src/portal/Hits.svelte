<script lang="ts">
  // What the books say about a search.
  import { api } from '../lib/api.ts'; import Icon from '../lib/Icon.svelte';
  let { q, little, others, waiting, open }: { q: string; little: boolean; others: number; waiting: boolean; open: (book: string, path: string) => void } = $props();
  let hits = $state<{ book: string; bookTitle: string; title: string; path: string; text: string }[] | null>(null);
  api(`kid/read?q=${encodeURIComponent(q)}`).then((r) => (hits = r.hits)).catch(() => (hits = []));
</script>
{#if hits?.length}<section><h2><Icon name="library" size={20} />{little ? 'In your books' : 'In the Library'}</h2><ul>{#each hits as h}<li><button onclick={() => open(h.book, h.path)}><b>{h.title}</b>{#if h.text}<span>{h.text}</span>{/if}<small>{h.bookTitle}</small></button></li>{/each}</ul></section>
{:else if hits && !others && !waiting}<p>{little ? 'Nothing here for that. Try another word!' : 'Nothing matched. Try a different word, or fewer words.'}</p>{/if}
<style>
  section { margin-top: 34px } h2 { display: flex; align-items: center; gap: 9px; font-size: 1.12rem; font-weight: 650; margin-bottom: 12px } ul { display: grid; gap: 10px; max-width: 760px } p { color: var(--soft); font-size: 1.05rem }
  button { display: block; width: 100%; text-align: left; padding: 14px 18px; border-radius: var(--r); background: var(--card); box-shadow: 0 0 0 1px var(--line) } button:hover { box-shadow: 0 0 0 2px var(--accent) } b { font-weight: 650; font-size: 1.05rem } span { margin-top: 3px; line-height: 1.45; color: var(--soft); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden } small { display: block; margin-top: 6px; font-size: .8rem; color: var(--soft) }
  :global(.little) section { margin-inline: auto; max-width: 760px }
</style>
