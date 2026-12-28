<script lang="ts">
  // Time left, small. A sun on its path for the younger looks, a ring and a number for the older ones.
  import { leftText, young } from './copy.ts';
  let { left, part, look, wide = false }: { left: number | null; part: number; look: string; wide?: boolean } = $props();
  const t = $derived(1 - part), low = $derived(left !== null && left <= 600), C = 2 * Math.PI * 9;
</script>
{#if left !== null}
  {#if young(look) || look === 'g8'}
    <div class="sun path" class:g8={look === 'g8'} class:low role="img" aria-label="{leftText(left)} left"><svg viewBox="0 0 96 40"><path d="M8 34Q48-8 88 34" fill="none" stroke="currentColor" stroke-opacity=".28" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 7" /><circle cx={8 + 80 * t} cy={34 - 84 * t * (1 - t)} r="8" fill="#ffc52e" stroke="#d98a00" stroke-width="1.500" /></svg>{#if look !== 'g3'}<b>{leftText(left)}</b>{/if}</div>
  {:else}
    <div class="sun ring" class:wide class:low role="img" aria-label="{leftText(left)} left"><svg viewBox="0 0 22 22"><circle cx="11" cy="11" r="9" fill="none" stroke="currentColor" stroke-opacity=".2" stroke-width="2.500" /><circle cx="11" cy="11" r="9" fill="none" stroke="var(--accent)" stroke-width="2.500" stroke-linecap="round" stroke-dasharray="{C * part} {C}" transform="rotate(-90 11 11)" /></svg><b>{leftText(left)}</b>{#if wide}<span>left today</span>{/if}</div>
  {/if}
{/if}
<style>
  .sun { display: flex; align-items: center; gap: 8px; flex: none; margin-left: auto; font-size: .92rem; font-variant-numeric: tabular-nums } b { font-weight: 600; white-space: nowrap } .path svg { width: 74px } .ring svg { width: 22px } .low b { color: var(--accent) } .wide { margin: 0; padding: 12px; border-top: 1px solid var(--line) } .wide span { color: var(--soft) }
  @media (max-width: 480px) { .path svg { width: 52px } .g8 svg { display: none } }
</style>
