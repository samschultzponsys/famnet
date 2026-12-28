<script lang="ts">
  // The sky behind the younger looks. The sun crosses it as the day's time is used, so it doubles as the clock.
  let { look, night = false, left = 1, still = false, band = false }: { look: string; night?: boolean; left?: number; still?: boolean; band?: boolean } = $props();
  const t = $derived(Math.min(1, Math.max(0, 1 - left)));
  // `band` keeps the path in the strip above the content, where cards never cover it.
  const x = $derived(band ? 56 + t * 36 : 12 + t * 76), bend = $derived(Math.pow(2 * t - 1, 2)), y = $derived(20 + bend * 40);
  const stars = Array.from({ length: 46 }, (_, i) => [(i * 137.5) % 1000, (i * 61.8 + (i % 7) * 23) % 330, 1 + (i % 3) * 0.7]);
</script>
<div class="scene {look}" class:night class:still class:dusk={!night && left < 0.15} aria-hidden="true" style:--x="{x}%" style:--y={band ? `${56 + bend * 26}px` : `${y}%`}>
  <div class="stars"><svg viewBox="0 0 1000 400" preserveAspectRatio="xMidYMid slice">{#each stars as [a, b, r]}<circle cx={a} cy={b} {r} fill="#fff" />{/each}</svg></div>
  {#if look !== 'g8'}<div class="clouds"><svg viewBox="0 0 400 100"><path d="M40 70a20 20 0 0 1 4-39 28 28 0 0 1 53-7 22 22 0 0 1 33 19 14 14 0 0 1-2 27z" fill="var(--cloud)" /></svg><svg viewBox="0 0 400 100"><path d="M240 60a15 15 0 0 1 3-29 21 21 0 0 1 40-5 17 17 0 0 1 25 14 10 10 0 0 1-1 20z" fill="var(--cloud)" /></svg></div>{/if}
  <div class="sun"><svg viewBox="0 0 100 100">
    {#if night}<path d="M66 80A36 36 0 1 1 52 15a30 30 0 0 0 14 65z" fill="var(--sun)" />
    {:else}<circle cx="50" cy="50" r="46" fill="var(--sun)" opacity=".22" /><circle cx="50" cy="50" r="35" fill="var(--sun)" />
      {#if look === 'g3'}<circle cx="39" cy="48" r="3.400" fill="#8a4b12" /><circle cx="61" cy="48" r="3.400" fill="#8a4b12" /><path d="M40 58c5 6 15 6 20 0" stroke="#8a4b12" stroke-width="3.400" stroke-linecap="round" fill="none" />{/if}{/if}
  </svg></div>
  <svg class="land" viewBox="0 0 1200 300" preserveAspectRatio="none">
    {#if look === 'g3'}
      <path d="M0 170C160 70 330 80 520 150s420 60 680-60v210H0z" fill="var(--l1)" /><path d="M0 210c220-90 420-60 640 0s380 30 560-40v130H0z" fill="var(--l2)" /><path d="M0 262c260-50 520-30 760 0s320 10 440-20v58H0z" fill="var(--l3)" />
    {:else if look === 'g6'}
      <path d="M90 165c40-70 130-95 200-50 40 25 60 40 90 50z" fill="var(--l1)" /><path d="M770 165c50-50 110-60 170-30 60 5 120-40 190 30z" fill="var(--l1)" /><path d="M0 162h1200v138H0z" fill="var(--l2)" /><path d="M0 205c50-14 100-14 150 0s100 14 150 0 100-14 150 0 100 14 150 0 100-14 150 0 100 14 150 0 100-14 150 0 100 14 150 0v95H0z" fill="var(--l3)" /><path d="M0 252c50-14 100-14 150 0s100 14 150 0 100-14 150 0 100 14 150 0 100-14 150 0 100 14 150 0 100-14 150 0 100 14 150 0v48H0z" fill="var(--l4)" />
    {:else}
      <path d="M0 190 130 90l80 60L350 40l130 110 90-60 150 100 130-120 140 110 90-60 120 90v90H0z" fill="var(--l1)" /><path d="M0 230l170-100 110 80 160-110 150 110 130-70 160 90 140-110 180 110v70H0z" fill="var(--l2)" /><path d="M0 262l120-50 140 50 190-70 170 70 160-50 170 50 130-60 120 50v48H0z" fill="var(--l3)" />
    {/if}
  </svg>
  {#if look === 'g3'}<div class="props"><svg viewBox="0 0 120 130"><path d="M54 78h12v46H54z" fill="var(--trunk)" /><circle cx="60" cy="48" r="38" fill="var(--tree)" /><circle cx="38" cy="66" r="20" fill="var(--tree)" /><circle cx="84" cy="64" r="22" fill="var(--tree)" /><circle cx="48" cy="40" r="5" fill="var(--fruit)" /><circle cx="76" cy="54" r="5" fill="var(--fruit)" /><circle cx="60" cy="70" r="5" fill="var(--fruit)" /></svg></div>
  {:else if look === 'g6'}<div class="boat"><svg viewBox="0 0 120 110"><path d="M58 8v66" stroke="var(--hull)" stroke-width="5" stroke-linecap="round" /><path d="M63 12c26 14 36 34 36 56H63z" fill="var(--sail)" /><path d="M53 24C36 34 26 50 24 68h29z" fill="var(--sail2)" /><path d="M12 76h96c-4 18-16 28-34 28H42c-16 0-26-10-30-28z" fill="var(--hull)" /></svg></div>{/if}
</div>
<style>
  .scene { position: absolute; inset: 0; overflow: hidden; background: linear-gradient(var(--sky1), var(--sky2) 78%); transition: background .8s }
  .sun { position: absolute; left: var(--x); top: var(--y); width: clamp(64px, 11vmin, 128px); translate: -50% -50%; transition: left 1.2s ease-out, top 1.2s ease-out }
  .sun svg { display: block; overflow: visible }
  .land { position: absolute; left: 0; right: 0; bottom: -1px; width: 100%; height: 46% }
  .stars { position: absolute; inset: 0; opacity: 0; transition: opacity 1.2s } .stars svg { width: 100%; height: 100% } .night .stars { opacity: .8 }
  .clouds svg { position: absolute; width: clamp(280px, 40vw, 520px); top: 8%; left: 18%; animation: drift 46s ease-in-out infinite alternate } .clouds svg + svg { left: 38%; top: 15%; animation-duration: 64s; animation-direction: alternate-reverse }
  .props { position: absolute; right: 7%; bottom: 19%; width: clamp(56px, 11vmin, 120px); transform-origin: 50% 100%; animation: sway 6s ease-in-out infinite alternate }
  .boat { position: absolute; left: 60%; bottom: 14.5%; width: clamp(56px, 11vmin, 120px); transform-origin: 50% 90%; animation: bob 4.500s ease-in-out infinite alternate }
  .still * { animation: none !important }
  @keyframes drift { to { translate: 60px } } @keyframes sway { from { rotate: -1.500deg } to { rotate: 1.500deg } } @keyframes bob { from { rotate: -3deg; translate: 0 2px } to { rotate: 3deg; translate: 0 -4px } }
  .g3 { --sky1: #6ec6f2; --sky2: #dff5ff; --sun: #ffc52e; --cloud: #fff; --l1: #9ed989; --l2: #6fc26c; --l3: #46a45a; --tree: #2f8f55; --trunk: #8a5a3b; --fruit: #ff6b57 }
  .g3.night { --sky1: #1b2558; --sky2: #5a5aa6; --sun: #ffeeb0; --cloud: #6f74b8; --l1: #3b5f86; --l2: #2b4d74; --l3: #1d3a5f; --tree: #1b4a5a; --trunk: #3a3350; --fruit: #c9607a }
  .g6 { --sky1: #ffb887; --sky2: #fff0cf; --sun: #ff7d3f; --cloud: #fff7ea; --l1: #5fae72; --l2: #4fc3bd; --l3: #28a3a6; --l4: #17808d; --sail: #fff; --sail2: #ffd34f; --hull: #b5432a }
  .g6.night { --sky1: #1c2350; --sky2: #7a5a93; --sun: #fff0c4; --cloud: #7c6ba6; --l1: #35557a; --l2: #2a5f86; --l3: #1e4a70; --l4: #143657; --sail: #d9def2; --sail2: #c99e5a; --hull: #6a2f3c }
  .g3.dusk { --sky1: #f59a7a; --sky2: #ffe3b0; --cloud: #ffe9d8 } .g6.dusk { --sky1: #c9607f; --sky2: #ffc98f }
  .g8 { --sky1: #1f6fa6; --sky2: #ffd2a0; --sun: #ffe08a; --l1: #6f9fb8; --l2: #3b7391; --l3: #1d4d68 }
  .g8.night { --sky1: #0c1830; --sky2: #40527f; --sun: #f7edcf; --l1: #2f466f; --l2: #1f3154; --l3: #13213b }
  @media (prefers-reduced-motion: reduce) { .scene * { animation: none !important; transition: none !important } }
</style>
