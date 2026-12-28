<script lang="ts">
  import type { Snippet } from 'svelte'; import Icon from '../lib/Icon.svelte';
  let { title, close, children, foot, wide = false }: { title: string; close: () => void; children: Snippet; foot?: Snippet; wide?: boolean } = $props();
  let d: HTMLDialogElement; $effect(() => { d.showModal(); d.focus(); return () => d.close(); });
</script>
<!-- svelte-ignore a11y_autofocus --><dialog bind:this={d} tabindex="-1" autofocus class:wide aria-label={title} oncancel={(e) => { e.preventDefault(); close(); }}>
  <header><h2>{title}</h2><button class="btn quiet" onclick={close} aria-label="Close"><Icon name="x" size={20} /></button></header>
  <div class="body">{@render children()}</div>{#if foot}<footer>{@render foot()}</footer>{/if}
</dialog>
<style>
  dialog { outline: none; border: 0; padding: 0; width: min(520px, calc(100vw - 24px)); max-height: min(860px, calc(100dvh - 24px)); border-radius: 18px; background: var(--card); color: var(--ink); box-shadow: 0 24px 80px rgb(0 0 0 / .35); overflow: hidden } dialog[open] { display: flex; flex-direction: column; animation: in .18s ease-out } .wide { width: min(780px, calc(100vw - 24px)) } dialog::backdrop { background: rgb(8 20 26 / .5) }
  header { display: flex; justify-content: space-between; align-items: center; padding: 14px 12px 12px 22px; border-bottom: 1px solid var(--line) } .body { padding: 20px 22px; overflow: auto; flex: 1 } footer { display: flex; gap: 10px; justify-content: flex-end; flex-wrap: wrap; padding: 14px 22px; border-top: 1px solid var(--line) } @keyframes in { from { opacity: 0; translate: 0 12px } }
</style>
