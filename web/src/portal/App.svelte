<script lang="ts">
  import '@fontsource-variable/fredoka'; import '@fontsource-variable/lexend'; import '@fontsource-variable/figtree';
  import '../lib/base.css'; import './looks.css';
  import { api, ApiError } from '../lib/api.ts';
  import Picker from './Picker.svelte';
  import Portal from './Portal.svelte';
  import Rest from './Rest.svelte';

  let me = $state<any>(null), phase = $state<'load' | 'pick' | 'in' | 'offline'>('load');
  async function load() {
    try { me = await api('kid/me'); phase = 'in'; }
    catch (e) {
      const x = e as ApiError;
      if (x.code === 'device') return location.replace('/');
      if (x.status === 401) { me = null; phase = 'pick'; } else { phase = 'offline'; setTimeout(load, 4000); }
    }
  }
  load();
  const dark = matchMedia('(prefers-color-scheme: dark)'); let sysDark = $state(dark.matches); dark.onchange = (e) => (sysDark = e.matches);
  const gone = (device: boolean) => { if (device) location.replace('/'); else { me = null; history.replaceState(null, '', '/'); phase = 'pick'; } };
</script>
{#if phase === 'pick'}<Picker {sysDark} done={load} />
{:else if phase === 'in' && me}{#key me.nickname + me.look}<Portal bind:me {sysDark} {gone} reload={load} />{/key}
{:else if phase === 'offline'}<div class="look g8 a-sky" class:dark={sysDark}><Rest look="g8" title="Can't reach FamNet" text="Check the Wi-Fi. This page will come back by itself." /></div>{/if}
