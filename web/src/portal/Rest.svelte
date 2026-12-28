<script lang="ts">
  // Nightfall: time is up, paused, or offline. Always calm, never a scolding.
  import Scene from '../lib/Scene.svelte'; import type { Snippet } from 'svelte'; import { young } from './copy.ts';
  let { look, title, text, children }: { look: string; title: string; text: string; children?: Snippet } = $props();
  const scene = $derived(young(look) || look === 'g8');
</script>
<main class="rest {look}" class:plain={!scene}>
  {#if scene}<Scene {look} night left={0.5} />{:else}<svg class="arc" viewBox="0 0 400 120" aria-hidden="true"><path d="M20 100Q200-40 380 100" fill="none" stroke="var(--line)" stroke-width="2" stroke-dasharray="2 8" stroke-linecap="round" /><path d="M0 100h400" stroke="var(--line)" stroke-width="2" /><path d="M364 100a16 16 0 0 1 32 0z" fill="var(--accent)" /></svg>{/if}
  <div class="words" role="status"><h1>{title}</h1><p>{text}</p>{@render children?.()}</div>
</main>
<style>
  .rest { min-height: 100dvh; display: grid; place-items: center; position: relative; text-align: center; padding: 24px; color: #fff }
  .words { position: relative; max-width: 30ch; margin-bottom: 8vh; animation: up .7s ease-out }
  h1 { font-size: clamp(2rem, 7vmin, 4rem); line-height: 1.05; font-weight: 600; text-wrap: balance }
  p { margin-top: 14px; font-size: clamp(1.1rem, 2.600vmin, 1.500rem); line-height: 1.45; opacity: .92; text-wrap: balance }
  .g8 h1 { font-weight: 650; letter-spacing: -.02em }
  .plain { color: var(--ink); background: var(--bg); align-content: center; gap: 28px } .plain .words { margin: 0; max-width: 44ch } .plain h1 { font-size: 1.900rem; letter-spacing: -.02em } .plain p { font-size: 1rem; color: var(--soft); opacity: 1 }
  .arc { width: min(320px, 70vw); overflow: visible }
  @keyframes up { from { opacity: 0; translate: 0 14px } }
</style>
