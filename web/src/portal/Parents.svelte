<script lang="ts">
  // Only in the laptop app. The app sees this address, stops it, and opens its own PIN screen.
  import Icon from '../lib/Icon.svelte';
  let { plain = false }: { plain?: boolean } = $props();
</script>
<a href="/__parent" class:plain><Icon name="lock" size={18} />Parents</a>
<style>
  a { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 12px; margin-top: 6px; border-radius: calc(var(--r) * .5); font-weight: 600; text-decoration: none; color: var(--soft) } a:hover { background: color-mix(in srgb, currentColor 14%, transparent) }
  .plain { display: inline-flex; margin: 30px 0 0 8px; padding: 0 18px; border-radius: 99px; color: inherit; opacity: .85 }
</style>
