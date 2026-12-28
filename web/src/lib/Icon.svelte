<script lang="ts" module>
  // One drawn set, 24 x 24, round ends. `fill` marks shapes that are solid.
  const P: Record<string, string> = {
    home: '<path d="M4 11.2 12 4.5l8 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"/><path d="M9.7 20.5v-5.3h4.6v5.3"/>',
    laptop: '<rect x="4.5" y="5" width="15" height="10.5" rx="1.5"/><path d="M2.5 19h19"/>',
    back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>', forward: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>', down: '<path d="m6 9.5 6 6 6-6"/>',
    refresh: '<path d="M19 8.5A8 8 0 1 0 20 12"/><path d="M19.6 4v4.8h-4.8"/>',
    heart: '<path d="M12 19.7 4.9 12.8a4.6 4.6 0 0 1 6.5-6.5l.6.6.6-.6a4.6 4.6 0 0 1 6.5 6.5z"/>',
    heartFull: '<path fill="currentColor" d="M12 19.7 4.9 12.8a4.6 4.6 0 0 1 6.5-6.5l.6.6.6-.6a4.6 4.6 0 0 1 6.5 6.5z"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.5 15.5 4.7 4.7"/>',
    library: '<path d="M12 6.8C10 5.2 7 4.8 3.8 5v13.2c3.2-.2 6.2.2 8.2 1.8 2-1.6 5-2 8.200-1.800V5C17 4.800 14 5.200 12 6.800z"/><path d="M12 6.800V20"/>',
    arcade: '<path d="M7.200 7.500h9.600a4.700 4.700 0 0 1 4.600 5.500l-.7 3.700a2.500 2.500 0 0 1-4.300 1.200L14.700 16H9.300l-1.700 1.900a2.500 2.500 0 0 1-4.300-1.200L2.600 13a4.700 4.700 0 0 1 4.600-5.500z"/><path d="M8.300 10v3.600M6.500 11.800h3.600"/><circle cx="15.200" cy="13" r=".9" fill="currentColor"/><circle cx="17.200" cy="10.700" r=".9" fill="currentColor"/>',
    studio: '<path d="M14.800 4.600a2.200 2.200 0 0 1 3.100 0l1.500 1.500a2.200 2.200 0 0 1 0 3.100L9 19.600l-5.300.7.700-5.300z"/><path d="m12.700 6.700 4.600 4.600"/>',
    museum: '<path d="m3.500 9 8.500-5 8.500 5z"/><path d="M5.800 9v8M10 9v8M14 9v8M18.200 9v8M3.800 20h16.400M5 17h14"/>',
    aquarium: '<path d="M3.500 12c2.600-4 5.600-5.500 8.700-5.500 3 0 5.300 2 6.800 5.500-1.500 3.500-3.800 5.500-6.800 5.500-3.100 0-6.100-1.500-8.700-5.500z" transform="matrix(-1 0 0 1 22.500 0)"/><path d="M17.500 12c1.200-1.800 2.300-2.800 3.700-3.400-.4 2.300-.4 4.500 0 6.800-1.400-.6-2.500-1.600-3.700-3.400z"/><circle cx="7.800" cy="11" r=".9" fill="currentColor"/>',
    pets: '<path d="M12 12.500c2.700 0 5 2.600 5 5 0 1.700-1.200 2.500-2.500 2.500-1 0-1.700-.5-2.500-.5s-1.500.5-2.500.5C8.200 20 7 19.200 7 17.500c0-2.400 2.300-5 5-5z"/><ellipse cx="5.500" cy="11" rx="1.500" ry="2"/><ellipse cx="9.500" cy="6.800" rx="1.600" ry="2.200"/><ellipse cx="14.500" cy="6.800" rx="1.600" ry="2.200"/><ellipse cx="18.500" cy="11" rx="1.500" ry="2"/>',
    messages: '<path d="M5.500 5h13A2.500 2.500 0 0 1 21 7.500v7a2.500 2.500 0 0 1-2.500 2.500H12l-4.500 3.500V17h-2A2.500 2.500 0 0 1 3 14.500v-7A2.500 2.500 0 0 1 5.500 5z"/>',
    mystuff: '<path d="M4 8.500h16V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M3 5h18v3.500H3zM10 12.500h4"/>',
    clock: '<circle cx="12" cy="12" r="8.300"/><path d="M12 7.300V12l3 2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>',
    erase: '<path d="M9 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-6-6z"/><path d="m11.500 9.500 5 5M16.500 9.500l-5 5"/>',
    users: '<circle cx="9" cy="8.500" r="3.500"/><path d="M2.800 19.500c.5-3.600 3-5.500 6.200-5.500s5.700 1.900 6.200 5.500M15.500 5.300a3.500 3.500 0 0 1 0 6.400M17.600 14.500c2 .8 3.300 2.500 3.600 5"/>',
    device: '<rect x="4" y="5" width="16" height="11" rx="1.500"/><path d="M2.500 19.500h19"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.500"/><rect x="13" y="4" width="7" height="7" rx="1.500"/><rect x="4" y="13" width="7" height="7" rx="1.500"/><rect x="13" y="13" width="7" height="7" rx="1.500"/>',
    pause: '<path d="M8.500 5.500v13M15.500 5.500v13"/>', play: '<path d="M8 5.300v13.400L18.500 12z"/>', moon: '<path d="M19.500 14.500A8 8 0 1 1 9.500 4.500a6.500 6.500 0 0 0 10 10z"/>',
    trash: '<path d="M4.5 7h15M9.500 7V4.500h5V7M6.500 7l.8 12.500h9.400L17.500 7M10.300 10.500v5.500M13.700 10.500v5.500"/>',
    upload: '<path d="M12 15.500V4.500M7.500 8.500 12 4l4.500 4.500M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/>', download: '<path d="M12 4v11M7.500 11 12 15.500 16.500 11M4.500 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3"/>',
    lock: '<rect x="5" y="10.500" width="14" height="9.500" rx="2"/><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500"/>', key: '<circle cx="8" cy="15.500" r="4"/><path d="m11 12.500 8-8M16 7.500l2.500 2.500"/>',
    eye: '<path d="M2.800 12C5 8 8.300 6 12 6s7 2 9.200 6c-2.200 4-5.500 6-9.200 6s-7-2-9.200-6z"/><circle cx="12" cy="12" r="2.700"/>', alert: '<path d="M12 4 2.800 19.500h18.400z"/><path d="M12 10v4.500M12 17v.01"/>',
    leave: '<path d="M10 4.500H6.500a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10M15.500 8l4 4-4 4M19 12H9.500"/>', more: '<circle cx="5.500" cy="12" r="1.200" fill="currentColor"/><circle cx="12" cy="12" r="1.200" fill="currentColor"/><circle cx="18.500" cy="12" r="1.200" fill="currentColor"/>',
  };
  export const hasIcon = (n: string) => n in P;
</script>
<script lang="ts">
  let { name, size = 24, weight = 1.8 }: { name: string; size?: number | string; weight?: number } = $props();
</script>
<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={weight} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{@html P[name] ?? P.grid}</svg>
<style>svg { display: block; flex: none }</style>
