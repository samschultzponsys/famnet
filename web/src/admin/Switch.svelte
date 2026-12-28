<script lang="ts">
  let { on, set, label, hint = '', disabled = false }: { on: boolean; set: (v: boolean) => void; label: string; hint?: string; disabled?: boolean } = $props();
</script>
<label class="sw" class:disabled><span class="grow"><b>{label}</b>{#if hint}<small>{hint}</small>{/if}</span><input type="checkbox" role="switch" checked={on} {disabled} onchange={(e) => set(e.currentTarget.checked)} /><i></i></label>
<style>
  .sw { display: flex; align-items: center; gap: 16px; cursor: pointer; min-height: 44px; position: relative } .disabled { cursor: default } b { font-weight: 600; display: block } small { display: block; color: var(--soft); font-size: .86rem; line-height: 1.45; margin-top: 2px } input { position: absolute; opacity: 0; right: 0; width: 46px; height: 28px }
  i { flex: none; width: 46px; height: 28px; border-radius: 99px; background: color-mix(in srgb, var(--soft) 55%, transparent); position: relative; transition: background .15s } i::after { content: ''; position: absolute; left: 3px; top: 3px; width: 22px; height: 22px; border-radius: 50%; background: #fff; transition: translate .15s; box-shadow: 0 1px 3px rgb(0 0 0 / .3) } input:checked + i { background: var(--accent) } input:checked + i::after { translate: 18px 0 } input:focus-visible + i { outline: 3px solid color-mix(in srgb, var(--accent) 45%, transparent); outline-offset: 2px } input:disabled + i { opacity: .5 }
</style>
